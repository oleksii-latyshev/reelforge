import type { Draft, Node, NodeType } from '@/core/api';

export type { NodeType };

export type WorkflowNode = Node;

export type Note = Draft['notes'][number];

export type WorkflowEdge = {
  readonly from: string;
  readonly to: string;
  readonly max_rounds: number | null;
};

export type Workflow = Omit<Draft, 'edges'> & { readonly edges: readonly WorkflowEdge[] };

export type Point = WorkflowNode['position'];

export type Arrow = { readonly source: string; readonly target: string };

export type Ports = { readonly from: string; readonly to: string };

export type Provider = NodeType['providers'][number];

export type SavedWorkflow = {
  readonly id: string;
  readonly name: string;
  readonly updated_at: string;
  readonly workflow: Workflow;
};

export type LoadedWorkflow = {
  readonly workflow: Workflow;
  readonly types: readonly NodeType[];
};
