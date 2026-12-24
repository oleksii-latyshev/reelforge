import { aDoneJob, aWorkflow, stepsOf, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

test('while a job runs the canvas follows its steps and cannot be changed', async ({
  app,
  videoPage,
  workflowPage,
  api,
}) => {
  const { canvas, panel, dialog } = workflowPage;
  await app.open();
  await videoPage.generate(TOPIC);
  await app.show('Workflow');
  await expect(canvas.step('Script')).toContainText('Waiting');
  const id = api.jobs.latest;

  api.jobs.step(id, 'keyframes', { status: 'running', scenes_done: 1, scenes_total: 6 });

  await expect(canvas.step('Keyframes')).toContainText('Scene 2 of 6');
  await expect(workflowPage.text('Drawing keyframes · scene 2 of 6')).toBeVisible();
  await expect(canvas.addButton).toBeHidden();
  await expect(workflowPage.runButton).toBeHidden();

  await canvas.select('Script');

  await expect(
    workflowPage.text('Wait until this video is finished to change the steps.'),
  ).toBeVisible();
  await expect(panel.textbox('Your instructions')).not.toBeEditable();
  await expect(panel.deleteStepButton).toBeHidden();

  await workflowPage.openWorkflows();

  await expect(dialog.openButton('Explainer reel')).toBeDisabled();
  await expect(dialog.importButton).toBeDisabled();
});

test('a finished job shows measured steps and can be run again', async ({
  app,
  workflowPage,
  api,
}) => {
  api.jobs.add(aDoneJob());

  await app.open('/?job=job-1&view=workflow');

  await expect(workflowPage.canvas.step('Script')).toContainText('1 min 5 s · 1.9 GB');
  await workflowPage.canvas.select('Script');
  await expect(workflowPage.panel.region('Script')).toContainText('Peak memory');
  await workflowPage.run();
  await expect.poll(() => api.jobs.requests).toHaveLength(1);
  expect(api.jobs.requests[0]?.workflow).toBeDefined();
});

test('a failed job offers Retry over the canvas, without Run', async ({
  app,
  workflowPage,
  api,
}) => {
  api.jobs.add(aDoneJob({ status: 'failed', video: null }));
  await app.open('/?job=job-1&view=workflow');
  await expect(workflowPage.actions.retryButton).toBeVisible();
  await expect(workflowPage.runButton).toBeHidden();

  await workflowPage.actions.retry();

  await expect.poll(() => api.jobs.retried).toEqual(['job-1']);
});

test('a finished critic shows its score on the canvas and in its panel', async ({
  app,
  workflowPage,
  api,
}) => {
  const workflow = aWorkflow({}, 'explainer-with-critic');
  const steps = stepsOf(workflow).map((step) => ({
    ...step,
    status: 'done' as const,
    seconds: 65,
  }));
  api.jobs.add(aDoneJob({ steps }), workflow);
  api.jobs.putFile('job-1', 'critic/loop.json', {
    max_rounds: 3,
    scores: [6, 7, 7],
    ended: 'limit',
    kept: 2,
  });
  api.jobs.putFile('job-1', 'critic/answer.json', {
    score: 7,
    weakest_scene: 2,
    problems: [{ scene: 2, text: 'says something that is wrong' }],
    notes: 'Scene 2 says octopuses are fish.',
    pass_score: 9,
    passed: false,
  });

  await app.open('/?job=job-1&view=workflow');

  await expect(workflowPage.canvas.step('Critic')).toContainText('7 of 10');
  await workflowPage.canvas.select('Critic');
  await expect(workflowPage.panel.region('Critic')).toContainText(
    'Below the pass score of 9. Weakest: scene 2.',
  );
  await expect(workflowPage.panel.region('Critic')).toContainText(
    'Scene 2 says something that is wrong.',
  );
  await expect(workflowPage.panel.region('Critic')).toContainText(
    'No round passed in 3 rounds. Kept round 2, the best score. Scores by round: 6, 7, 7.',
  );
});
