import { create } from 'zustand';
import { Node, Edge } from 'reactflow';

export interface TraceStep {
  jobId: string;
  stepName: string;
  status: 'PENDING' | 'SUCCESS' | 'FAILED';
  payload: any;
  location: {
    file: string;
    line: number;
  };
  duration?: number;
  previousStep?: string;
  timestamp: number;
}

interface TraceStore {
  nodes: Node[];
  edges: Edge[];
  addTraceStep: (step: TraceStep) => void;
  clearTrace: () => void;
}

export const useStore = create<TraceStore>((set, get) => ({
  nodes: [],
  edges: [],
  clearTrace: () => set({ nodes: [], edges: [] }),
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
        style: step.status === 'FAILED' ? { backgroundColor: '#fee2e2', cursor: 'pointer' } : { cursor: 'pointer' },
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