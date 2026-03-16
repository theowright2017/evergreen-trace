import { evergreen } from "./index";

// Simple Node-style test (compatible with node --test once compiled)
// exported for use in dist/index.test.js
export async function testAlsPropagation() {
  const events: any[] = [];
  const originalSend = (evergreen as any).__test__?.sendTelemetry;

  if (originalSend) {
    (evergreen as any).__test__.sendTelemetry = (payload: any) => {
      events.push(payload);
      originalSend(payload);
    };
  }

  try {
    await evergreen.run("job-123", async () => {
      await evergreen.__autoStep(
        "outer",
        { file: "test.ts", line: 1, column: 0 },
        async () => {
          await evergreen.__autoStep(
            "inner",
            { file: "test.ts", line: 5, column: 0 },
            async () => 42,
          );
        },
        {},
      );
    });

    const started = events.filter((e) => e.event === "NODE_STARTED");
    const outerStarted = started.find((e) => e.stepName === "outer");
    const innerStarted = started.find((e) => e.stepName === "inner");

    if (!outerStarted || !innerStarted) {
      throw new Error("Expected NODE_STARTED events for outer and inner");
    }

    if (outerStarted.jobId !== "job-123") {
      throw new Error("outer.jobId mismatch");
    }
    if (innerStarted.jobId !== "job-123") {
      throw new Error("inner.jobId mismatch");
    }
    if (outerStarted.previousStep !== undefined) {
      throw new Error("outer.previousStep should be undefined");
    }
    if (innerStarted.previousStep !== "outer") {
      throw new Error("inner.previousStep should be 'outer'");
    }
  } finally {
    if (originalSend) {
      (evergreen as any).__test__.sendTelemetry = originalSend;
    }
  }
}

