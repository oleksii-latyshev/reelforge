import { portable, type Workflow } from '@/core/workflow-draft';

export function toFile(workflow: Workflow): string {
  return `${JSON.stringify(portable(workflow), null, 2)}\n`;
}

export function fileName(workflow: Workflow): string {
  const words = workflow.name.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? ['reelforge'];
  return `${words.join('-').slice(0, 60)}.workflow.json`;
}
