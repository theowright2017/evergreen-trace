To achieve the "set and forget" experience described in the spec, the most robust and standard approach is to build a **Babel Plugin**. Babel is the underlying AST (Abstract Syntax Tree) parser for many build tools (including Vite, Next.js, and standard Webpack setups), making a Babel plugin highly portable.

### **1. Project Setup**

We will create a new package alongside the SDK for the compiler plugin.

1. **Create the Package:** Create packages/evergreen-babel-plugin.

1. **Initialize:** Run npm init -y and install the necessary Babel dependencies:

- npm install --save-dev @babel/core @babel/types typescript @types/node

1. **TypeScript Config:** Set up a tsconfig.json to compile the plugin to standard CommonJS (since Babel configurations usually expect CJS modules).

### **2. The Babel Plugin Architecture**

A Babel plugin is essentially a "Visitor" object that listens for specific types of AST nodes as Babel parses a file.

We need to target three specific Node types to catch all function variations:

1. FunctionDeclaration (e.g., async function processData() {})

1. FunctionExpression (e.g., const processData = async function() {})

1. ArrowFunctionExpression (e.g., const processData = async () => {})

### **3. AST Transformation Logic**

For every function node the visitor encounters, the plugin will perform the following steps:

**Step A: Filter for Targets**

- Check if the function is async (using node.async === true).

- *Optional:* Check if it has an export modifier, depending on how aggressive you want the auto-instrumentation to be.

**Step B: Extract Metadata Statically**

Instead of the SDK guessing where it is at runtime, the compiler reads this at build time:

- **Function Name:** Extract from [node.id.name](http://node.id.name) (for declarations) or traverse up to the parent VariableDeclarator to get the variable name. Fallback to "anonymous".

- **File Path:** Extract from state.file.opts.filename.

- **Line Number:** Extract from node.loc.start.line.

**Step C: Auto-Inject the SDK Import**

To ensure evergreen.__autoStep is available, the plugin should visit the Program node (the top of the file) and automatically inject:

import { evergreen } from 'evergreen-sdk';

(It should check if the import already exists to avoid duplicates).

**Step D: Rewrite the Function Body**

This is the core AST manipulation. The plugin will:

1. Take the existing function body (node.body).

1. Wrap it inside a brand new AST node representing async () => { /* original body */ }.

1. Create an AST node representing the call to evergreen.__autoStep(name, location, wrappedBody).

1. Replace the original function body with return evergreen.__autoStep(...).

### **4. Updating the Backend SDK**

Currently, the SDK (packages/evergreen-sdk/src/index.ts) only exposes step(). We need to add the internal __autoStep method that the compiler will target.

1. Add __autoStep(name: string, location: { file: string, line: number }, fn: () => any) to the evergreen export.

1. The implementation will be nearly identical to the current step() function, with one major performance improvement: **Remove the new Error().stack logic.**

1. Instead, it will directly use the location object passed in by the compiler plugin. This guarantees zero runtime performance hit for extracting stack traces.

### **5. Testing & Verification Plan**

1. **Unit Testing the AST:** We can use @babel/core's transformAsync method in a test script to feed it a raw string of code (e.g., async function test() { return 1; }) and assert that the output string contains the evergreen.__autoStep wrapper.

1. **Integration Test:** Update the mock-backend to run its files through Babel using our local plugin, verifying that normal, unwrapped async functions emit NODE_STARTED and NODE_COMPLETED telemetry automatically.

---

**Example of the Transformation Goal:**

*Developer writes:*

*// mock-backend/worker.ts*

export async function processPayment(*amount*: number) {

  const tax = amount * 0.2;

  return amount + tax;

}

*Compiler Plugin outputs (invisibly during build):*

import { evergreen } from "evergreen-sdk";

export async function processPayment(*amount*: number) {

  return evergreen.__autoStep(

    "processPayment", 

    { file: "/mock-backend/worker.ts", line: 2 }, 

    async () => {

      const tax = amount * 0.2;

      return amount + tax;

    }

  );

}