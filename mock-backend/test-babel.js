const babel = require('@babel/core');
const path = require('path');

const code = `
export async function processPayment(amount) {
  const tax = amount * 0.2;
  return amount + tax;
}

const downloadData = async () => {
  return "data";
}
`;

const pluginPath = path.resolve(__dirname, '../packages/evergreen-babel-plugin/dist/index.js');

const output = babel.transformSync(code, {
  plugins: [pluginPath],
  filename: '/mock-backend/worker.ts',
  sourceType: 'module'
});

console.log("--- Original Code ---");
console.log(code);
console.log("\n--- Transformed Code ---");
console.log(output.code);
