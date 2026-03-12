import { create } from "zustand";
import { Node, Edge, Position } from "reactflow";
import dagre from "dagre";

export interface ApiCallMeta {
  callee: string;
  arg0?: string;
}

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
  children?: string[];
  context?: any;
  apiCalls?: ApiCallMeta[];
  __not_async?: boolean;
  timestamp?: number;
}

export interface GhostNodePayload {
  stepName: string;
  location: {
    file: string;
    line: number;
  };
  expectedParent?: string;
}

const dagreGraph = new dagre.graphlib.Graph();
dagreGraph.setDefaultEdgeLabel(() => ({}));

const nodeWidth = 200;
const nodeHeight = 80;

export const getLayoutedElements = (
  nodes: Node[],
  edges: Edge[],
  direction = "TB",
) => {
  const isHorizontal = direction === "LR";
  dagreGraph.setGraph({ rankdir: direction });

  nodes.forEach((node) => {
    dagreGraph.setNode(node.id, { width: nodeWidth, height: nodeHeight });
  });

  edges.forEach((edge) => {
    dagreGraph.setEdge(edge.source, edge.target);
  });

  dagre.layout(dagreGraph);

  const newNodes = nodes.map((node) => {
    const nodeWithPosition = dagreGraph.node(node.id);
    const newNode = { ...node };

    newNode.targetPosition = isHorizontal ? Position.Left : Position.Top;
    newNode.sourcePosition = isHorizontal ? Position.Right : Position.Bottom;

    // We are shifting the dagre node position (anchor=center center) to the top left
    // so it matches the React Flow node anchor point (top left).
    newNode.position = {
      x: nodeWithPosition.x - nodeWidth / 2,
      y: nodeWithPosition.y - nodeHeight / 2,
    };

    return newNode;
  });

  return { nodes: newNodes, edges };
};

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

      return getLayoutedElements(currentNodes, state.edges);
    });
  },
  addTraceStep: (step) => {
    // Stage 2: ignore internal/anonymous helper nodes (like promise/timeout callbacks)
    if (step.stepName === "anonymous") {
      return;
    }

    const newNodeId = step.stepName || step.jobId;

    set((state) => {
      // Find existing node to preserve its position, whether it's a GHOST or active
      const existingNode = state.nodes.find((n) => n.id === newNodeId);

      // If we've already received a SUCCESS/FAILED for this node, and this is the PENDING message
      // arriving slightly out of order, we shouldn't downgrade it back to PENDING.
      // But we DO want to process its `children` array to spawn ghost nodes!
      const shouldDowngradeStatus = !(
        existingNode &&
        (existingNode.data.status === "SUCCESS" ||
          existingNode.data.status === "FAILED") &&
        step.status === "PENDING"
      );

      const position = existingNode
        ? existingNode.position
        : { x: state.nodes.length * 200, y: state.nodes.length * 100 };

      let newNode: Node;
      if (shouldDowngradeStatus) {
        const baseData = {
          label: step.stepName,
          payload: step.payload,
          status: step.status,
          location: step.location,
          context: (step as any).context,
          apiCalls: (step as any).apiCalls,
          __not_async: (step as any).__not_async,
        };

        let style: React.CSSProperties = {
          cursor: "pointer",
          borderStyle: "solid",
        };

        if (step.status === "FAILED") {
          style = {
            ...style,
            backgroundColor: "#fee2e2",
            borderColor: "#b91c1c",
            borderWidth: 2,
          };
        } else if (step.status === "PENDING") {
          // Very strong visual language for "currently processing"
          style = {
            ...style,
            borderColor: "#facc15",
            borderWidth: 3,
            boxShadow: "0 0 18px rgba(250, 204, 21, 0.95)",
            background: "radial-gradient(circle at 30% 30%, #fef3c7, #0f172a)",
            color: "#111827",
          };
        } else {
          // SUCCESS or other terminal states: calm but clear
          style = {
            ...style,
            borderColor: "#4ade80",
            borderWidth: 2,
            backgroundColor: "#022c22",
            color: "#ecfdf5",
          };
        }

        newNode = {
          id: newNodeId,
          position,
          data: baseData,
          style,
        };
      } else {
        // Keep the existing node's data (like SUCCESS/FAILED status)
        newNode = { ...existingNode! };
      }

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

      return getLayoutedElements(newNodes, newEdges);
    });
  },
}));
