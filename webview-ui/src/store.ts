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

export const getLayoutedElements = (nodes: Node[], edges: Edge[], direction = 'TB') => {
  const isHorizontal = direction === 'LR';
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
    const newNodeId = step.stepName || step.jobId;

    set((state) => {
      // Find existing node to preserve its position, whether it's a GHOST or active
      const existingNode = state.nodes.find((n) => n.id === newNodeId);

      // If we've already received a SUCCESS/FAILED for this node, and this is the PENDING message 
      // arriving slightly out of order, we shouldn't downgrade it back to PENDING.
      // But we DO want to process its `children` array to spawn ghost nodes!
      const shouldDowngradeStatus = !(existingNode && (existingNode.data.status === 'SUCCESS' || existingNode.data.status === 'FAILED') && step.status === 'PENDING');

      const position = existingNode
        ? existingNode.position
        : { x: state.nodes.length * 200, y: state.nodes.length * 100 };

      let newNode: Node;
      if (shouldDowngradeStatus) {
        newNode = {
          id: newNodeId,
          position,
          data: {
            label: step.stepName,
            payload: step.payload,
            status: step.status,
            location: step.location,
            context: (step as any).context,
            apiCalls: (step as any).apiCalls,
            __not_async: (step as any).__not_async,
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

      // If this step reported child calls (via Babel dynamic injection), spawn ghost nodes for them!
      if (step.children && step.children.length > 0) {
        step.children.forEach((childName, i) => {
          const childId = childName;
          const childExists = newNodes.some(n => n.id === childId);
          if (!childExists) {
            // Position child below the current node
            newNodes.push({
              id: childId,
              position: { x: position.x + (i * 200) - ((step.children!.length * 200)/2) + 100, y: position.y + 150 },
              data: {
                label: childName,
                status: "GHOST",
                location: { file: "unknown", line: 0 } // We don't know file statically here yet
              },
              style: {
                opacity: 0.3,
                borderStyle: "dashed",
                borderWidth: "2px",
                cursor: "pointer",
              }
            });

            // Connect the ghost edge
            const ghostEdgeId = `e-${newNodeId}-${childId}`;
            newEdges.push({
              id: ghostEdgeId,
              source: newNodeId,
              target: childId,
              animated: false,
              style: { strokeDasharray: '5,5', opacity: 0.3 }
            });
          }
        });
      }

      return getLayoutedElements(newNodes, newEdges);
    });
  },
}));
