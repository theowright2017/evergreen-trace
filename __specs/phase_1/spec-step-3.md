# Phase 3 Implementation Plan: The "Deep Link"

This phase bridges the gap between the visual ReactFlow dashboard and the actual source code. It implements a bidirectional workflow where clicking a node in the UI forces VS Code to open the exact file and highlight the specific line where the telemetry snapshot was captured.

## Step 1: Handle Node Clicks in the Webview

We need to capture user clicks on the ReactFlow canvas and pass that information back to the VS Code Extension Host.

**Update ReactFlow Configuration (`App.tsx`):**
- Add the `onNodeClick` event listener to the `<ReactFlow>` component.
- The callback signature provides the clicked `Node` object. 

**Send Message to VS Code:**
- Extract the original `TraceStep` data (specifically the `location` object containing `file` and `line`) from the node's `data` property.
- Since we are inside a Webview, we must use the special VS Code API to send a message outwards:
  ```javascript
  vscode.postMessage({
      command: 'jumpToCode',
      location: node.data.location
  });
  ```
  *(Note: The `vscode` API instance is acquired via `acquireVsCodeApi()` in the HTML shell, so you may need to pass it down to the React app or re-acquire it).*

## Step 2: Listen for Messages in the Extension Host

The Extension Host needs to actively listen for the `'jumpToCode'` command sent by the Webview.

**Update the Webview Provider (`extension.ts`):**
- Inside the `resolveWebviewView` method of `TraceWebviewProvider`, attach a listener:
  ```typescript
  webviewView.webview.onDidReceiveMessage(message => {
      if (message.command === 'jumpToCode') {
          handleJumpToCode(message.location);
      }
  });
  ```

## Step 3: Implement Code Navigation & Path Resolution

Once the Extension Host receives the `file` and `line` coordinates, it must tell the VS Code editor to open that file.

**Path Resolution:**
- Implement logic to handle both absolute and relative paths safely.
- If the path is relative (e.g., `src/processor.js`), resolve it against the current workspace using `vscode.workspace.workspaceFolders[0].uri.fsPath`.

**Open and Highlight the Document:**
- Use `vscode.workspace.openTextDocument(vscode.Uri.file(resolvedPath))` to load the file into memory.
- Use `vscode.window.showTextDocument(document)` to open the tab.
- Convert the 1-indexed telemetry line number to VS Code's 0-indexed system (`line - 1`).
- Create a `vscode.Selection(line, 0, line, 0)` and set the editor's selection to highlight the exact line of code.
- Use `editor.revealRange` to ensure the editor scrolls to that line if it is off-screen.

## Step 4: Add Gutter Decorations (Visual Feedback)

To make the integration feel native, we will add a small Evergreen icon to the gutter (left margin) of the text editor next to the trace line.

**Create the Decoration Type:**
- In `extension.ts` (outside the main functions), define a global decoration using `vscode.window.createTextEditorDecorationType()`.
- Configure it to use the `media/icon.svg` as a `gutterIconPath`.

**Apply the Decoration:**
- After `showTextDocument` successfully opens the file, apply the decoration to the targeted line using `editor.setDecorations(decorationType, [range])`.
- Ensure that previous decorations are cleared if the user clicks a different node, so only the actively inspected trace step is highlighted.

## Constraints & Error Handling
- **File Not Found:** If the path does not exist on the user's local machine, do not crash. Catch the error and use `vscode.window.showErrorMessage('Could not find file at path: ...')`.
- **Invalid Line Numbers:** Ensure the `line` number exists within the document bounds before attempting to highlight it.
