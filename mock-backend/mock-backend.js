const WebSocket = require('ws');

// Connect to the Extension's WebSocket server
const ws = new WebSocket('ws://localhost:3000');

ws.on('open', function open() {
  console.log('Connected to Evergreen Trace Relay');

  const mockPing = {
    jobId: 'job-123',
    stepName: 'Test Task Start',
    status: 'PENDING',
    payload: { message: 'Hello from Node.js' },
    location: { file: '/path/to/mock-backend.js', line: 15 },
    timestamp: Date.now()
  };

  // Send the mock data
  ws.send(JSON.stringify(mockPing));
  console.log('Telemetry payload sent:', mockPing);
  
  // Close after a brief delay
  setTimeout(() => ws.close(), 1000);
});

ws.on('error', function error(err) {
  console.error('Connection failed (is the VS Code extension running?):', err.message);
});