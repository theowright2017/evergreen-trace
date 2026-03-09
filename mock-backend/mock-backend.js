const WebSocket = require("ws");

// Connect to the Extension's WebSocket server
const ws = new WebSocket("ws://localhost:3000");

ws.on("open", function open() {
  console.log("Connected to Evergreen Trace Relay");

  // Clear previous traces
  ws.send(JSON.stringify({ type: "CLEAR" }));

  const steps = [
    {
      jobId: "job-123",
      stepName: "Download Data",
      status: "SUCCESS",
      payload: { source: "s3://bucket/data.csv" },
      location: { file: "mock-backend/mock-backend.js", line: 15 },
      timestamp: Date.now(),
    },
    {
      jobId: "job-123",
      stepName: "Process Data",
      status: "PENDING",
      previousStep: "Download Data",
      payload: { status: "Processing 1000 rows..." },
      location: {
        file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/mock-backend.js",
        line: 24,
      },
      timestamp: Date.now() + 2000,
    },
    {
      jobId: "job-123",
      stepName: "Process Data", // Sending same stepName to simulate state update
      status: "FAILED",
      previousStep: "Download Data",
      payload: { error: "Row 500: Unexpected null value" },
      location: {
        file: "/Users/user/Desktop/coding-projects/backend/evergreen-trace/mock-backend/mock-backend.js",
        line: 33,
      },
      timestamp: Date.now() + 4000,
    },
  ];

  let currentStep = 0;

  const interval = setInterval(() => {
    if (currentStep < steps.length) {
      const step = steps[currentStep];
      ws.send(JSON.stringify(step));
      console.log("Telemetry payload sent:", step.stepName, "-", step.status);
      currentStep++;
    } else {
      clearInterval(interval);
      console.log("All steps sent. Closing connection in 1s...");
      setTimeout(() => ws.close(), 1000);
    }
  }, 2000); // Send a step every 2 seconds
});

ws.on("error", function error(err) {
  console.error(
    "Connection failed (is the VS Code extension running?):",
    err.message,
  );
});
