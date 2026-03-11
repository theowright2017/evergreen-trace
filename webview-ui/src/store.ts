import { create } from "zustand";
import { Node, Edge } from "reactflow";

export interface TraceStep {
  jobId: string;
  stepName: string;
  status: "PENDING" | "SUCCESS" | "FAILED" | "GHOST";
  payload?: any;
  location: {
    file: string;
    line: number;
  };
  duration?: number;
  previousStep?: string;
  timestamp?: number;
}

export interface GhostNodePayload {
  stepName: string;
  location: {
    file: string;
    line: number;
  };
}

interface TraceStore {
  nodes: Node[];
  edges: Edge[];
  addTraceStep: (step: TraceStep) => void;
  setGhostNodes: (ghosts: GhostNodePayload[]) => void;
  clearTrace: () => void;
}

export const useStore = create<TraceStore>((set, get) => ({
  nodes: [],
  edges: [],
  clearTrace: () =>
    set((state) => {
      // Keep ghost nodes when clearing trace
      const ghostNodes = state.nodes.filter((n) => n.data.status === "GHOST");
      return { nodes: ghostNodes, edges: [] };
    }),
  setGhostNodes: (ghosts) => {
    set((state) => {
      const currentNodes = [...state.nodes];

      ghosts.forEach((ghost) => {
        const nodeId = ghost.stepName;
        const exists = currentNodes.some((n) => n.id === nodeId);

        console.info("--nodes", ghost);

        if (!exists) {
          // Calculate grid layout position based on the total number of nodes to prevent stacking
          const index = currentNodes.length;
          const columns = 3;
          const x = (index % columns) * 250;
          const y = Math.floor(index / columns) * 150;

          currentNodes.push({
            id: nodeId,
            position: { x, y }, // Simple grid layout
            data: {
              label: ghost.stepName,
              status: "GHOST",
              location: ghost.location,
            },
            style: {
              opacity: 0.3,
              borderStyle: "dashed",
              borderWidth: "2px",
              cursor: "pointer",
            },
          });
        }
      });

      return { nodes: currentNodes };
    });
  },
  addTraceStep: (step) => {
    const newNodeId = step.stepName || step.jobId;

    set((state) => {
      // Find existing node to preserve its position, whether it's a GHOST or active
      const existingNode = state.nodes.find((n) => n.id === newNodeId);

      // If we've already received a SUCCESS/FAILED for this node in this exact render cycle
      // (because it executed synchronously), and this is the PENDING message arriving slightly out of order
      // or at the same time, we shouldn't downgrade it back to PENDING.
      if (existingNode && (existingNode.data.status === 'SUCCESS' || existingNode.data.status === 'FAILED') && step.status === 'PENDING') {
        return state;
      }

      const position = existingNode
        ? existingNode.position
        : { x: state.nodes.length * 200, y: state.nodes.length * 100 };

      const newNode: Node = {
        id: newNodeId,
        position,
        data: {
          label: step.stepName,
          payload: step.payload,
          status: step.status,
          location: step.location,
        },
        style:
          step.status === "FAILED"
            ? {
                backgroundColor: "#fee2e2",
                cursor: "pointer",
                opacity: 1,
                borderStyle: "solid",
              }
            : { cursor: "pointer", opacity: 1, borderStyle: "solid" },
      };

      const filteredNodes = state.nodes.filter((n) => n.id !== newNodeId);
      const newNodes = [...filteredNodes, newNode];
      let newEdges = [...state.edges];

      if (step.previousStep) {
        const edgeId = `e-${step.previousStep}-${newNodeId}`;
        const newEdge: Edge = {
          id: edgeId,
          source: step.previousStep,
          target: newNodeId,
          animated: step.status === "PENDING",
          style:
            step.status === "PENDING"
              ? { stroke: "#eab308", filter: "drop-shadow(0 0 5px #eab308)" }
              : {},
        };
        // Remove existing edge if we are updating
        newEdges = newEdges.filter((e) => e.id !== edgeId);
        newEdges.push(newEdge);
      }

      return { nodes: newNodes, edges: newEdges };
    });
  },
}));
