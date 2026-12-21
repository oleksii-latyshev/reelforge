import { $ } from 'bun';

type Label = { name: string; color: string; description: string };
type Milestone = { title: string; description: string };

const AREA_COLOR = 'BFD4F2';
const SIZE_COLOR = 'EDEDED';

const LABELS: Label[] = [
  { name: 'type:feat', color: '1D76DB', description: 'New capability' },
  { name: 'type:fix', color: 'D73A4A', description: 'Bug fix' },
  { name: 'type:perf', color: 'F59E0B', description: 'Performance or memory work' },
  { name: 'type:refactor', color: '7C8794', description: 'No behaviour change' },
  { name: 'type:chore', color: '586069', description: 'Tooling, deps, config, benchmarks' },
  { name: 'type:docs', color: '0E8A16', description: 'Docs only' },
  { name: 'type:test', color: '5319E7', description: 'Tests only' },
  {
    name: 'area:pipeline',
    color: AREA_COLOR,
    description: 'Pipeline steps, model manager, resume',
  },
  { name: 'area:providers', color: AREA_COLOR, description: 'Local and cloud provider adapters' },
  { name: 'area:api', color: AREA_COLOR, description: 'FastAPI server, job queue, worker' },
  { name: 'area:web', color: AREA_COLOR, description: 'React web app' },
  { name: 'area:landing', color: AREA_COLOR, description: 'Public landing page and demo' },
  { name: 'area:ci', color: AREA_COLOR, description: 'CI and repository tooling' },
  { name: 'area:docs', color: AREA_COLOR, description: 'Documentation and portfolio material' },
  { name: 'priority:p0', color: 'B60205', description: 'Breaks a promise the product makes' },
  { name: 'priority:p1', color: 'D93F0B', description: 'Next' },
  { name: 'priority:p2', color: 'FBCA04', description: 'Wanted' },
  { name: 'priority:p3', color: 'C2E0C6', description: 'Nice to have' },
  { name: 'size:xs', color: SIZE_COLOR, description: 'Under an hour' },
  { name: 'size:s', color: SIZE_COLOR, description: 'One session' },
  { name: 'size:m', color: SIZE_COLOR, description: 'Two or three sessions' },
  { name: 'size:l', color: SIZE_COLOR, description: 'Four or more sessions' },
  { name: 'size:xl', color: SIZE_COLOR, description: 'Epic: split into child issues first' },
  { name: 'blocked', color: '000000', description: 'Waiting on something outside this issue' },
  { name: 'needs-decision', color: 'D876E3', description: 'Needs the owner to decide' },
];

const MILESTONES: Milestone[] = [
  { title: 'Stage 0 — Foundations', description: 'Monorepo, tooling, CI, docs, issue workflow' },
  { title: 'Stage 1 — Benchmarks', description: 'Time and peak memory of each local model' },
  { title: 'Stage 2 — CLI pipeline', description: 'Topic to MP4 from the command line' },
  { title: 'Stage 3 — Model manager', description: 'One model at a time, metrics, resume' },
  { title: 'Stage 4 — API and queue', description: 'FastAPI, SQLite queue, worker, SSE' },
  { title: 'Stage 5 — Web app', description: 'Topic to video in the browser' },
  { title: 'Stage 6 — Consistency', description: 'Same character across keyframes' },
  {
    title: 'Stage 7 — Cloud adapters',
    description: 'ElevenLabs live; fal and Replicate on fixtures',
  },
  { title: 'Stage 8 — AI video', description: 'LTX-Video for selected scenes' },
  { title: 'Stage 9 — Portfolio', description: 'Demo, gallery, README, article, licence' },
  {
    title: 'Architecture',
    description: 'Code requirements, layered structure, Effect on the web, typed API contexts',
  },
];

const repo = (await $`gh repo view --json nameWithOwner --jq .nameWithOwner`.text()).trim();

async function upsertLabel(label: Label): Promise<void> {
  await $`gh label create ${label.name} --repo ${repo} --color ${label.color} --description ${label.description} --force`.quiet();
}

async function existingMilestones(): Promise<string[]> {
  return (await $`gh api repos/${repo}/milestones?state=all --jq .[].title`.text()).split('\n');
}

async function createMissingMilestone(milestone: Milestone, existing: string[]): Promise<void> {
  if (existing.includes(milestone.title)) return;
  await $`gh api repos/${repo}/milestones -f title=${milestone.title} -f description=${milestone.description}`.quiet();
}

for (const label of LABELS) await upsertLabel(label);
const existing = await existingMilestones();
for (const milestone of MILESTONES) await createMissingMilestone(milestone, existing);
process.stdout.write(`${LABELS.length} labels and ${MILESTONES.length} milestones are in place\n`);
