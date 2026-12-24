import { aDoneJob, aJob, aWorkflow, stepsOf, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';
import type { FakeApi } from '../fixtures/api/fake-api';

const ANSWER = {
  score: 9,
  weakest_scene: 1,
  notes: 'Tighten the hook.',
  pass_score: 8,
  passed: true,
};

function criticJob(api: FakeApi, status: 'done' | 'running' = 'done') {
  const workflow = aWorkflow({}, 'explainer-with-critic');
  const steps = stepsOf(workflow).map((step) => ({
    ...step,
    status: 'done' as const,
    seconds: 65,
  }));
  api.jobs.add(aDoneJob({ steps, status }), workflow);
  api.jobs.putFile('job-1', 'critic/loop.json', {
    max_rounds: 3,
    scores: [9],
    ended: 'passed',
    kept: 1,
  });
}

test('closing the step library gives the focus back to the button that opened it', async ({
  app,
  page,
  workflowPage,
}) => {
  const { canvas, library, panel } = workflowPage;
  await app.open('/?view=workflow');
  await canvas.add();
  await expect(library.search).toBeFocused();

  await page.keyboard.press('Escape');

  await expect(canvas.addButton).toBeFocused();

  const between = canvas.graph.getByRole('button', {
    name: 'Add a step between Script and Keyframes',
  });
  await between.click();
  await panel.close();

  await expect(between).toBeFocused();
});

test('running an empty canvas opens the library, which gives the focus back to Run', async ({
  app,
  page,
  workflowPage,
  api,
}) => {
  const { library } = workflowPage;
  api.saved.add('Empty', { ...aWorkflow({ name: 'Empty' }), nodes: [], edges: [], notes: [] });
  await app.open('/?workflow=saved-1&view=workflow');

  await workflowPage.run();

  await expect(library.search).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(workflowPage.runButton).toBeFocused();
  expect(api.jobs.requests).toEqual([]);
});

test('Run opens the first step that cannot run', async ({ app, workflowPage, api }) => {
  const { canvas, panel } = workflowPage;
  await app.open('/?view=workflow');
  await canvas.disconnect('Voice', 'Subtitles');
  await expect(canvas.step('Subtitles')).toContainText('Needs Voice');

  await workflowPage.run();

  await expect(panel.region('Subtitles').getByRole('heading', { name: 'Subtitles' })).toBeFocused();
  expect(api.jobs.requests).toEqual([]);
});

test('a second click on Run while the job is being created sends nothing', async ({
  app,
  page,
  videoPage,
  workflowPage,
  api,
}) => {
  const gate = Promise.withResolvers<void>();
  await page.route('**/api/jobs', async (route) => {
    await gate.promise;
    await route.continue();
  });
  await app.open();
  await videoPage.topic.fill(TOPIC);
  await app.show('Workflow');
  await expect(workflowPage.canvas.step('Script')).toBeVisible();

  await workflowPage.runButton.dblclick();
  await page.getByRole('button', { name: 'Starting…' }).click({ force: true });
  gate.resolve();

  await expect(app.title).toHaveText(TOPIC);
  expect(api.jobs.requests).toHaveLength(1);
});

test('a status update does not close the open panel', async ({ app, workflowPage, api }) => {
  const { canvas, panel } = workflowPage;
  api.jobs.add(aJob({ status: 'running' }));
  await app.open('/?job=job-1&view=workflow');
  await canvas.select('Script');
  await expect(panel.region('Script')).toBeVisible();

  api.jobs.step('job-1', 'script', { status: 'running' });
  await expect(canvas.step('Script')).toContainText('Running');
  api.jobs.step('job-1', 'script', { status: 'done', seconds: 12 });

  await expect(panel.region('Script')).toContainText('12 s');
});

test('a looping step shows its round while it runs', async ({ app, workflowPage, api }) => {
  const workflow = aWorkflow({}, 'explainer-with-critic');
  api.jobs.add(aJob({ status: 'running', steps: stepsOf(workflow) }), workflow);
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.canvas.step('Critic')).toBeVisible();

  api.jobs.step('job-1', 'critic', { status: 'running', round: 2 });

  await expect(workflowPage.canvas.step('Critic')).toContainText('Round 2 of 3');
});

test('a critic that runs again is read again', async ({ app, workflowPage, api }) => {
  criticJob(api, 'running');
  api.jobs.putFile('job-1', 'critic/answer.json', ANSWER);
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.canvas.step('Critic')).toContainText('9 of 10');

  api.jobs.step('job-1', 'critic', { status: 'running' });
  await expect(workflowPage.canvas.step('Critic')).not.toContainText('9 of 10');
  api.jobs.putFile('job-1', 'critic/answer.json', { ...ANSWER, score: 6, passed: false });
  api.jobs.step('job-1', 'critic', { status: 'done', seconds: 70 });

  await expect(workflowPage.canvas.step('Critic')).toContainText('6 of 10');
});

test('a critic score that cannot be read shows no score and blocks nothing', async ({
  app,
  workflowPage,
  api,
}) => {
  criticJob(api);
  api.expectFailedRequest('/api/jobs/job-1/files/critic/answer.json');
  await app.open('/?job=job-1&view=workflow');

  await workflowPage.canvas.select('Critic');

  const critic = workflowPage.panel.region('Critic');
  await expect(critic).toContainText('1 min 5 s');
  await expect(critic).not.toContainText('Answer');
  await expect(workflowPage.canvas.step('Critic')).not.toContainText('of 10');
  await expect(workflowPage.runButton).toBeVisible();
});

test('a changed workflow shows no times or scores', async ({ app, workflowPage, api }) => {
  criticJob(api);
  api.jobs.putFile('job-1', 'critic/answer.json', ANSWER);
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.canvas.step('Critic')).toContainText('9 of 10');

  await workflowPage.setInstructions('Script', 'Short.');

  await expect(workflowPage.canvas.step('Critic')).not.toContainText('9 of 10');
  await expect(workflowPage.canvas.step('Script')).not.toContainText('1 min 5 s');
});

test('a status update does not read a finished critic again', async ({
  app,
  workflowPage,
  api,
}) => {
  criticJob(api, 'running');
  api.jobs.putFile('job-1', 'critic/answer.json', ANSWER);
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.canvas.step('Critic')).toContainText('9 of 10');

  api.jobs.step('job-1', 'voice', { status: 'running' });
  await expect(workflowPage.canvas.step('Voice')).toContainText('Running');

  expect(api.bodies('GET', '/api/jobs/job-1/files/critic/answer.json')).toHaveLength(1);
});

test('a frame critic says how many frames pass and what is wrong with the weak ones', async ({
  app,
  workflowPage,
  api,
}) => {
  const workflow = aWorkflow({}, 'explainer-with-frame-critic');
  const steps = stepsOf(workflow).map((step) => ({
    ...step,
    status: 'done' as const,
    seconds: 65,
  }));
  const good = { round: 1, broken_anatomy: 0.1, misses_prompt: 0.1, other_character: 0 };
  api.jobs.add(aDoneJob({ steps }), workflow);
  api.jobs.putFile('job-1', 'frame-critic/answer.json', {
    frames: [
      { scene: 1, ...good, passed: true },
      { scene: 2, ...good, round: 3, broken_anatomy: 0.6, passed: false },
    ],
    passed: false,
  });
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.canvas.step('Frame critic')).toContainText('1 of 2 pass');

  await workflowPage.canvas.select('Frame critic');

  const critic = workflowPage.panel.region('Frame critic');
  await expect(critic).toContainText('Scene 2: the body looks wrong. Kept drawing 3.');
  await expect(critic).toContainText('Send weak frames back to Keyframes');
});

test('the arrows say what one step gives to the next', async ({ app, workflowPage }) => {
  await app.open('/?view=workflow');

  await expect(workflowPage.canvas.graph.getByText('Speech')).toHaveCount(2);
  await expect(workflowPage.canvas.graph.getByText('Timed text')).toBeVisible();
  await expect(workflowPage.canvas.graph.getByText('Clips')).toBeVisible();
});
