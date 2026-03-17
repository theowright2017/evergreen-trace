import { AsyncLocalStorage } from "node:async_hooks";
import WebSocket from "ws";

interface EvergreenContext {
  jobId: string;
  previousStep?: string;
}

interface ApiCallMeta {
  callee: string;
  arg0?: string;
}

interface StepOptions {
  input?: any;
  children?: string[];
  apiCalls?: ApiCallMeta[];
  __not_async?: boolean;
}

const traceStorage = new AsyncLocalStorage<EvergreenContext>();
let ws: WebSocket | null = null;
let isConnected = false;
const pendingTelemetry: any[] = [];

// Connect to the VS Code Extension Hub
function connect() {
  if (
    ws &&
    (ws.readyState === WebSocket.CONNECTING || ws.readyState === WebSocket.OPEN)
  )
    return;

  try {
    ws = new WebSocket("ws://localhost:4321");

    ws.on("open", () => {
      isConnected = true;
      // Flush any telemetry that was emitted before the socket became ready.
      while (pendingTelemetry.length > 0) {
        const queued = pendingTelemetry.shift();
        if (queued) {
          sendTelemetry(queued);
        }
      }
    });

    ws.on("close", () => {
      isConnected = false;
      // Optionally implement reconnect logic here
    });

    ws.on("error", () => {
      isConnected = false;
      // Silently fail if extension is not running
    });
  } catch (error) {
    isConnected = false;
  }
}

// Ensure connection is attempted
connect();

function sanitizePayload(obj: any, maxDepth = 3): any {
  if (maxDepth <= 0) return "[Max Depth Reached]";

  if (obj === null || obj === undefined) return obj;
  if (typeof obj !== "object") return obj;

  if (obj instanceof Error) {
    return { name: obj.name, message: obj.message, stack: obj.stack };
  }

  if (Array.isArray(obj)) {
    return obj.map((item) => sanitizePayload(item, maxDepth - 1));
  }

  const sanitized: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    sanitized[key] = sanitizePayload(value, maxDepth - 1);
  }
  return sanitized;
}

function sendTelemetry(payload: any) {
  console.log("TELEMETRY EMITTED:", payload.stepName, payload.status);
  if (!ws || ws.readyState !== WebSocket.OPEN) {
    // Queue messages until the websocket is fully ready instead of dropping them.
    pendingTelemetry.push(payload);
    return;
  }

  try {
    ws.send(JSON.stringify(payload));
  } catch (error) {
    // Fire and forget, silently ignore send errors
  }
}

function extractLocationFromStack(
  stack?: string,
): { file: string; line: number } | undefined {
  if (!stack) return undefined;

  // The stack will look like:
  // Error
  //   at Object.step (/path/to/sdk/index.ts:...)
  //   at myBusinessLogic (/path/to/business/logic.ts:42:15)

  const lines = stack.split("\n");
  if (lines.length >= 3) {
    const callerLine = lines[2];
    const match =
      callerLine.match(/\((.+):(\d+):\d+\)/) ||
      callerLine.match(/at (.+):(\d+):\d+/);
    if (match && match.length >= 3) {
      return { file: match[1], line: parseInt(match[2], 10) };
    }
  }
  return undefined;
}

export const evergreen = {
  clear() {
    sendTelemetry({ type: "CLEAR" });
  },

  run<T>(jobId: string, fn: () => T): T {
    return traceStorage.run({ jobId }, fn);
  },

  async __autoStep<T>(
    name: string,
    location: { file: string; line: number; column?: number },
    fn: () => T | Promise<T>,
    options?: StepOptions,
  ): Promise<T> {
    const store = traceStorage.getStore();

    // If no context, just execute the function normally without tracing
    if (!store) {
      return await fn();
    }

    const { jobId, previousStep } = store;

    const timestamp = Date.now();
    const startTime = process.hrtime.bigint();

    // Emit NODE_STARTED
    sendTelemetry({
      event: "NODE_STARTED",
      status: "PENDING",
      jobId,
      stepName: name,
      previousStep,
      location,
      children: options?.children || [],
      apiCalls: options?.apiCalls || [],
      __not_async: options?.__not_async ?? false,
      timestamp,
    });

    // We must ensure subsequent nested steps know this step is their parent.
    // To do this, we run the inner function in a nested context.
    const newContext = { ...store, previousStep: name };

    try {
      // Execute the business logic within the new nested context
      const result = await traceStorage.run(newContext, async () => {
        return await fn();
      });

      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1000000;

      // Emit NODE_COMPLETED
      sendTelemetry({
        event: "NODE_COMPLETED",
        status: "SUCCESS",
        jobId,
        stepName: name,
        previousStep,
        payload: {
          input: sanitizePayload(options?.input),
          output: sanitizePayload(result),
        },
        context: {
          input: sanitizePayload(options?.input),
          output: sanitizePayload(result),
          duration: durationMs,
        },
        location,
        // include children and apiCalls again so the UI can still render ghost edges & API badges even if NODE_STARTED was missed
        children: options?.children || [],
        apiCalls: options?.apiCalls || [],
        __not_async: options?.__not_async ?? false,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1000000;

      // Emit NODE_FAILED
      sendTelemetry({
        event: "NODE_FAILED",
        status: "FAILED",
        jobId,
        stepName: name,
        previousStep,
        payload: {
          input: sanitizePayload(options?.input),
          error: sanitizePayload(error),
        },
        context: {
          input: sanitizePayload(options?.input),
          error: sanitizePayload(error),
          duration: durationMs,
        },
        location,
        timestamp: Date.now(),
      });

      // Re-throw so backend logic behaves normally
      throw error;
    }
  },

  async step<T>(
    name: string,
    fn: () => T | Promise<T>,
    options?: StepOptions,
  ): Promise<T> {
    const store = traceStorage.getStore();

    // If no context, just execute the function normally without tracing
    if (!store) {
      return await fn();
    }

    const { jobId, previousStep } = store;

    // Capture location using a throwaway error
    const locationError = new Error();
    const location = extractLocationFromStack(locationError.stack) || {
      file: "unknown",
      line: 0,
    };
    const timestamp = Date.now();
    const startTime = process.hrtime.bigint();

    // Emit NODE_STARTED
    sendTelemetry({
      event: "NODE_STARTED",
      status: "PENDING",
      jobId,
      stepName: name,
      previousStep,
      location,
      timestamp,
    });

    // We must ensure subsequent nested steps know this step is their parent.
    // To do this, we run the inner function in a nested context.
    const newContext = { ...store, previousStep: name };

    try {
      // Execute the business logic within the new nested context
      const result = await traceStorage.run(newContext, async () => {
        return await fn();
      });

      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1000000;

      // Emit NODE_COMPLETED
      sendTelemetry({
        event: "NODE_COMPLETED",
        status: "SUCCESS",
        jobId,
        stepName: name,
        previousStep,
        payload: {
          input: sanitizePayload(options?.input),
          output: sanitizePayload(result),
        },
        context: {
          input: sanitizePayload(options?.input),
          output: sanitizePayload(result),
          duration: durationMs,
        },
        location,
        timestamp: Date.now(),
      });

      return result;
    } catch (error) {
      const endTime = process.hrtime.bigint();
      const durationMs = Number(endTime - startTime) / 1000000;

      // Emit NODE_FAILED
      sendTelemetry({
        event: "NODE_FAILED",
        status: "FAILED",
        jobId,
        stepName: name,
        previousStep,
        payload: {
          input: sanitizePayload(options?.input),
          error: sanitizePayload(error),
        },
        context: {
          input: sanitizePayload(options?.input),
          error: sanitizePayload(error),
          duration: durationMs,
        },
        location,
        timestamp: Date.now(),
      });

      // Re-throw so backend logic behaves normally
      throw error;
    }
  },
};

// Test hooks to allow unit tests to observe telemetry behavior without
// depending on console output.
(evergreen as any).__test__ = {
  sendTelemetry,
};
