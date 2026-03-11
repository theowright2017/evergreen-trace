const { evergreen } = require('../packages/evergreen-sdk/dist/index.js');

async function downloadData() {
  return await evergreen.step('Download Data', async () => {
    // Simulate async work
    await new Promise(resolve => setTimeout(resolve, 1500));
    return { data: 'some raw data' };
  });
}

async function processData(input) {
  return await evergreen.step('Process Data', async () => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    return { processed: true, size: input.data.length };
  }, { input });
}

async function saveToDatabase(data) {
  return await evergreen.step('Save to DB', async () => {
    await new Promise(resolve => setTimeout(resolve, 1500));
    throw new Error('Database connection failed!');
  }, { input: data });
}

async function mainJob() {
  const jobId = 'job-' + Math.random().toString(36).substr(2, 9);
  
  // Wrap the entire job in `evergreen.run` to establish the AsyncLocalStorage context
  await evergreen.run(jobId, async () => {
    try {
      console.log(`Starting job ${jobId}`);
      
      const rawData = await downloadData();
      console.log('Downloaded data...');
      
      const processed = await processData(rawData);
      console.log('Processed data...');
      
      await saveToDatabase(processed);
      
      console.log(`Job ${jobId} completed successfully.`);
    } catch (err) {
      console.error(`Job ${jobId} failed:`, err.message);
    }
  });
}

// Ensure the WebSocket has time to connect
setTimeout(() => {
  evergreen.clear(); // Clear previous UI graph
  
  mainJob().then(() => {
    // Wait a bit before exiting to let telemetry finish sending
    setTimeout(() => process.exit(0), 1000);
  });
}, 500);