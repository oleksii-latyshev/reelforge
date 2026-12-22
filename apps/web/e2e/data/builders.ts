import recorded from '../../dev/mock-workflow.json' with { type: 'json' };
import type {
  JobModel,
  NodeTypeModel,
  SceneModel,
  StepModel,
  TemplateModel,
  Workflow,
  WorkflowCheck,
} from '../../src/core/api/bindings/openapi';

export const TOPIC = 'Why octopuses have three hearts';
export const VIDEO = 'assemble/final.mp4';

export const nodeTypes = recorded.nodes as NodeTypeModel[];
const templates = recorded.templates as TemplateModel[];

export function allTemplates(): TemplateModel[] {
  return structuredClone(templates);
}

export function aWorkflow(overrides: Partial<Workflow> = {}, templateId = 'explainer-reel') {
  const template = templates.find(({ id }) => id === templateId);
  if (!template) throw new Error(`mock-workflow.json has no template ${templateId}`);
  return { ...structuredClone(template.workflow), ...overrides };
}

function aStep(name: string, overrides: Partial<StepModel> = {}): StepModel {
  return {
    name,
    status: 'pending',
    scenes_done: 0,
    scenes_total: null,
    seconds: null,
    peak_memory_mb: null,
    error: null,
    round: null,
    ...overrides,
  };
}

export function stepsOf(workflow: Workflow): StepModel[] {
  return workflow.nodes.filter(({ type }) => type !== 'topic').map(({ id }) => aStep(id));
}

export function aScene(number: number, overrides: Partial<SceneModel> = {}): SceneModel {
  return {
    number,
    narration: `Narration of scene ${number}.`,
    image_prompt: `A small orange octopus, scene ${number}`,
    keyframe: null,
    keyframe_version: null,
    ...overrides,
  };
}

export function aDrawnScene(number: number, overrides: Partial<SceneModel> = {}): SceneModel {
  return aScene(number, {
    keyframe: `keyframes/scene-${String(number).padStart(2, '0')}.png`,
    keyframe_version: number,
    ...overrides,
  });
}

export function aJob(overrides: Partial<JobModel> = {}): JobModel {
  return {
    id: 'job-1',
    topic: TOPIC,
    status: 'queued',
    steps: stepsOf(aWorkflow()),
    scenes: [],
    video: null,
    ...overrides,
  };
}

export function aDoneJob(overrides: Partial<JobModel> = {}): JobModel {
  return aJob({
    status: 'done',
    video: VIDEO,
    scenes: [aDrawnScene(1), aDrawnScene(2)],
    steps: stepsOf(aWorkflow()).map((step) => ({
      ...step,
      status: 'done',
      seconds: 65,
      peak_memory_mb: 1900,
    })),
    ...overrides,
  });
}

export function aCheck(overrides: Partial<WorkflowCheck> = {}): WorkflowCheck {
  return {
    problems: [],
    peak: { node: 'keyframes', gb: 10.8 },
    limit_gb: 11,
    unmeasured: [],
    unused: [],
    ...overrides,
  };
}
