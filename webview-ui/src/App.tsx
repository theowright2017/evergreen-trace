import React, { useEffect } from "react";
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

  const onNodeClick = (event: React.MouseEvent, node: any) => {
    // Need to cast window to any to access vscode object
    console.log("---onNodeClick", node);
    const vscode = (window as any).vscode;
    if (vscode && node.data && node.data.location) {
      vscode.postMessage({
        command: "jumpToCode",
        location: node.data.location,
      });
    }
  };

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const traceData = event.data;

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

  return (
    <div style={{ height: "100vh", width: "100vw", display: 'flex', flexDirection: 'column' }}>
      <div style={{ position: 'absolute', top: 0, left: 0, zIndex: 100, background: 'rgba(0,0,0,0.8)', color: 'white', padding: '10px', fontSize: '12px', maxHeight: '200px', overflow: 'auto' }}>
        <strong>DEBUG STATE:</strong><br/>
        Total Nodes: {nodes.length}<br/>
        Names: {nodes.map(n => n.id).join(', ')}<br/>
      </div>
      <ReactFlow nodes={nodes} edges={edges} onNodeClick={onNodeClick}>
        <Background />
        <Controls />
      </ReactFlow>
    </div>
  );
};

const App = () => (
  <ReactFlowProvider>
    <Flow />
  </ReactFlowProvider>
);

export default App;
