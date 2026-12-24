import { aDoneJob, aWorkflow, stepsOf } from '../data/builders';
import { expect, test } from '../fixtures';

const KEPT = 'The steps before it are kept.';

test('a finished job is run again from Voice', async ({ app, workflowPage, api }) => {
  const { canvas, panel } = workflowPage;
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1&view=workflow');
  await canvas.select('Voice');
  await expect(panel.rerunButton).toHaveAccessibleDescription(new RegExp(KEPT));

  await panel.rerunButton.click();

  await expect.poll(() => api.jobs.rerun).toEqual(['voice']);
  await expect(panel.rerunButton).toBeHidden();
  await expect(canvas.step('Voice')).toContainText('Waiting');
  await expect(canvas.step('Script')).toContainText('1 min 5 s');
});

test('a looping critic says the whole loop runs again', async ({ app, workflowPage, api }) => {
  const { canvas, panel } = workflowPage;
  const workflow = aWorkflow({}, 'explainer-with-critic');
  const steps = stepsOf(workflow).map((step) => ({ ...step, status: 'done' as const }));
  api.jobs.add(aDoneJob({ steps }), workflow);
  api.jobs.putFile('job-1', 'critic/loop.json', {
    max_rounds: 3,
    scores: [9],
    ended: 'passed',
    kept: 1,
  });
  api.jobs.putFile('job-1', 'critic/answer.json', {
    score: 9,
    weakest_scene: 1,
    notes: 'Good.',
    pass_score: 8,
    passed: true,
  });
  await app.open('/?job=job-1&view=workflow');

  await canvas.select('Critic');

  await expect(panel.rerunButton).toHaveAccessibleDescription(/Redoes the whole loop/);
});

for (const status of ['running', 'waiting'] as const) {
  test(`a ${status} job cannot be run again from a step`, async ({ app, workflowPage, api }) => {
    const { canvas, panel } = workflowPage;
    api.jobs.add(aDoneJob({ status, video: null }));
    await app.open('/?job=job-1&view=workflow');

    await canvas.select('Voice');

    await expect(panel.region('Voice')).toBeVisible();
    await expect(panel.rerunButton).toBeHidden();
  });
}

test('an edited workflow offers no run from a step', async ({ app, workflowPage, api }) => {
  const { canvas, panel } = workflowPage;
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1&view=workflow');
  await canvas.select('Script');
  await expect(panel.rerunButton).toBeVisible();

  await panel.textbox('Your instructions').fill('Be brief.');

  await expect(panel.rerunButton).toBeHidden();
});
