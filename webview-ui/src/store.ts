import { create } from 'zustand';
import { Node, Edge } from 'reactflow';

export interface TraceStep {
  jobId: string;
  stepName: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED' | 'GHOST';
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
  clearTrace: () => set((state) => {
    // Keep ghost nodes when clearing trace
    const ghostNodes = state.nodes.filter(n => n.data.status === 'GHOST');
    return { nodes: ghostNodes, edges: [] };
  }),
  setGhostNodes: (ghosts) => {
    set((state) => {
      const currentNodes = [...state.nodes];
      
      ghosts.forEach((ghost, index) => {
        const nodeId = ghost.stepName;
        const exists = currentNodes.some(n => n.id === nodeId);
        
        if (!exists) {
          currentNodes.push({
            id: nodeId,
            position: { x: index * 200, y: index * 100 }, // Simple layout for now
            data: { 
              label: ghost.stepName, 
              status: 'GHOST', 
              location: ghost.location 
            },
            style: { 
              opacity: 0.3, 
              borderStyle: 'dashed',
              cursor: 'pointer' 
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
      const existingNode = state.nodes.find(n => n.id === newNodeId);
      
      const position = existingNode 
        ? existingNode.position 
        : { x: state.nodes.length * 200, y: state.nodes.length * 100 };

      const newNode: Node = {
        id: newNodeId,
        position,
        data: { label: step.stepName, payload: step.payload, status: step.status, location: step.location },
        style: step.status === 'FAILED' ? { backgroundColor: '#fee2e2', cursor: 'pointer', opacity: 1, borderStyle: 'solid' } : { cursor: 'pointer', opacity: 1, borderStyle: 'solid' },
      };

      const filteredNodes = state.nodes.filter(n => n.id !== newNodeId);
      const newNodes = [...filteredNodes, newNode];
      let newEdges = [...state.edges];

      if (step.previousStep) {
        const edgeId = `e-${step.previousStep}-${newNodeId}`;
        const newEdge: Edge = {
          id: edgeId,
          source: step.previousStep,
          target: newNodeId,
          animated: step.status === 'PENDING',
          style: step.status === 'PENDING' ? { stroke: '#eab308', filter: 'drop-shadow(0 0 5px #eab308)' } : {}
        };
        // Remove existing edge if we are updating
        newEdges = newEdges.filter(e => e.id !== edgeId);
        newEdges.push(newEdge);
      }

      return { nodes: newNodes, edges: newEdges };
    });
  }
}));