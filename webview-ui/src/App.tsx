import React, { useEffect, useState } from "react";
import ReactFlow, {
  Background,
  Controls,
  ReactFlowProvider,
  useReactFlow,
} from "reactflow";
import "reactflow/dist/style.css";
import { useStore, TraceStep, GhostNodePayload } from "./store";

const Flow = () => {
  const { nodes, edges, addTraceStep, setGhostNodes } = useStore();
  const { fitView } = useReactFlow();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const onNodeClick = (event: React.MouseEvent, node: any) => {
    // Need to cast window to any to access vscode object
    console.log("---onNodeClick", node);
    const vscode = (window as any).vscode;
    setSelectedNodeId(node.id);
    if (vscode && node.data && node.data.location) {
      vscode.postMessage({
        command: "jumpToCode",
        location: node.data.location,
      });
    }
  };

  // Handshake: tell the extension that the webview is ready to receive buffered telemetry
  useEffect(() => {
    const vscode = (window as any).vscode;
    if (vscode) {
      console.log(
        "HANDSHAKE: telling the extension that the webview is ready to receive buffered telemetry",
      );
      vscode.postMessage({ command: "webviewReady" });
    }
  }, []);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const traceData = event.data;
      console.log("TRACE RAW:", traceData);
      // Handle the CLEAR command
      if (traceData && traceData.type === "CLEAR") {
        useStore.getState().clearTrace();
        return;
      }

      if (traceData && traceData.type === "GHOST_NODES") {
        console.log("RECEIVED GHOST NODES IN APP.TSX!", traceData.nodes);
        setGhostNodes(traceData.nodes as GhostNodePayload[]);
        return;
      }

      if (traceData && traceData.status) {
        addTraceStep(traceData as TraceStep);
      }
    };

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [addTraceStep]);

  useEffect(() => {
    // Automatically center and zoom to fit whenever nodes change
    // Wrapped in setTimeout to ensure React has rendered the new nodes to the DOM
    if (nodes.length > 0) {
      setTimeout(() => {
        fitView({ padding: 0.2, duration: 800 });
      }, 50);
    }
  }, [nodes, fitView]);

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const selectedData: any = selectedNode?.data || {};

  return (
    <div
      style={{
        height: "100vh",
        width: "100vw",
        display: "flex",
        flexDirection: "row",
      }}
    >
      <div style={{ flex: 3, position: "relative" }}>
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            zIndex: 100,
            background: "rgba(0,0,0,0.8)",
            color: "white",
            padding: "10px",
            fontSize: "12px",
            maxHeight: "200px",
            overflow: "auto",
          }}
        >
          <strong>DEBUG STATE:</strong>
          <br />
          Total Nodes: {nodes.length}
          <br />
          Names: {nodes.map((n) => n.id).join(", ")}
          <br />
        </div>
        <ReactFlow nodes={nodes} edges={edges} onNodeClick={onNodeClick}>
          <Background />
          <Controls />
        </ReactFlow>
      </div>
      <div
        style={{
          flex: 2,
          borderLeft: "1px solid #333",
          background: "#0b1020",
          color: "#e5e7eb",
          padding: "12px",
          fontSize: "12px",
          overflow: "auto",
        }}
      >
        <h3 style={{ marginTop: 0, marginBottom: 8 }}>Node Details</h3>
        {selectedNode ? (
          <>
            <div style={{ marginBottom: 8 }}>
              <strong>Name:</strong> {selectedNode.id}
              {selectedData.__not_async && (
                <span
                  style={{
                    marginLeft: 8,
                    padding: "2px 6px",
                    borderRadius: 4,
                    background: "#1f2937",
                    color: "#fbbf24",
                    fontSize: 10,
                  }}
                >
                  sync
                </span>
              )}
            </div>
            {selectedData.location && (
              <div style={{ marginBottom: 8 }}>
                <strong>Location:</strong> {selectedData.location.file}:
                {selectedData.location.line}
              </div>
            )}
            <div style={{ marginBottom: 8 }}>
              <strong>Status:</strong> {selectedData.status}
            </div>
            {Array.isArray(selectedData.apiCalls) &&
              selectedData.apiCalls.length > 0 && (
                <div style={{ marginBottom: 8 }}>
                  <strong>API Calls:</strong>
                  <ul>
                    {selectedData.apiCalls.map((api: any, idx: number) => (
                      <li key={idx}>
                        {api.callee}
                        {api.arg0 ? `(${api.arg0})` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            {selectedData.context && (
              <div style={{ marginBottom: 8 }}>
                <strong>Context (input/output/duration):</strong>
                <pre
                  style={{
                    background: "#111827",
                    padding: "8px",
                    borderRadius: 4,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {JSON.stringify(selectedData.context, null, 2)}
                </pre>
              </div>
            )}
            {selectedData.payload && (
              <div style={{ marginBottom: 8 }}>
                <strong>Raw Payload:</strong>
                <pre
                  style={{
                    background: "#111827",
                    padding: "8px",
                    borderRadius: 4,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {JSON.stringify(selectedData.payload, null, 2)}
                </pre>
              </div>
            )}
          </>
        ) : (
          <div>Select a node to inspect its context.</div>
        )}
      </div>
    </div>
  );
};

const App = () => (
  <ReactFlowProvider>
    <Flow />
  </ReactFlowProvider>
);

export default App;
