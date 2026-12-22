import { aCheck } from '../data/builders';
import { expect, test } from '../fixtures';

test.beforeEach(async ({ app }) => {
  await app.open('/?view=workflow');
});

test('a late answer to an older check does not replace the newer one', async ({
  app,
  workflowPage,
  api,
}) => {
  await expect(workflowPage.text('Peak memory 10.8 of 11 GB, at Keyframes.')).toBeVisible();
  const older = api.workflows.holdNextCheck();
  const before = api.workflows.checked.length;
  await workflowPage.setInstructions('Script', 'First.');
  await expect.poll(() => api.workflows.checked.length).toBe(before + 1);
  const newer = 'The newer problem.';
  api.workflows.answerCheckWith(
    aCheck({
      peak: { node: 'keyframes', gb: 9 },
      problems: [{ message: newer, node: null, port: null }],
    }),
  );
  await workflowPage.panel.textbox('Your instructions').fill('Second.');
  await expect(workflowPage.text(`It cannot run yet: ${newer}`)).toBeVisible();

  await app.handled('/api/workflows/check', () =>
    older.release(aCheck({ peak: { node: 'keyframes', gb: 3 } })),
  );

  await expect(workflowPage.text(`It cannot run yet: ${newer}`)).toBeVisible();
  await expect(workflowPage.text('Peak memory 9 of 11 GB, at Keyframes.')).toBeVisible();
});

test('a problem from the API blocks the run and opens its step', async ({ workflowPage, api }) => {
  const message = 'Keyframes needs FAL_KEY.';
  const problems = [{ message, node: 'keyframes', port: null }];
  api.workflows.answerCheckWith(aCheck({ problems }));
  await workflowPage.setInstructions('Script', 'Short.');
  await expect(workflowPage.text(`It cannot run yet: ${message}`)).toBeVisible();

  await workflowPage.run();

  await expect(workflowPage.panel.region('Keyframes')).toBeVisible();
  expect(api.jobs.requests).toEqual([]);
});

test('the check reports memory over the limit, unmeasured and unused steps', async ({
  workflowPage,
  api,
}) => {
  api.workflows.answerCheckWith(
    aCheck({ peak: { node: 'keyframes', gb: 14 }, unmeasured: ['motion'], unused: ['depth'] }),
  );

  await workflowPage.setInstructions('Script', 'Short.');

  await expect(
    workflowPage.text(
      'Peak memory 14 GB at Keyframes, above the 11 GB limit. This Mac may become very slow. Not measured: Motion.',
    ),
  ).toBeVisible();
  await expect(
    workflowPage.text('Nothing uses the result of Depth, but a run still spends time on it.'),
  ).toBeVisible();
  await expect(workflowPage.canvas.step('Depth')).toContainText('Nothing uses it');
});
