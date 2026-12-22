import { aDoneJob, aJob } from '../data/builders';
import { expect, test } from '../fixtures';

test('a status update leaves the zoomed graph where it is', async ({ app, workflowPage, api }) => {
  const { canvas } = workflowPage;
  api.jobs.add(aJob({ status: 'running' }));
  await app.open('/?job=job-1&view=workflow');
  await expect(canvas.step('Script')).toBeVisible();
  await canvas.zoom('Zoom in');
  await canvas.zoom('Zoom in');
  const before = await canvas.box('Script');

  api.jobs.step('job-1', 'script', { status: 'running' });

  await expect(canvas.step('Script')).toContainText('Running');
  expect(await canvas.box('Script')).toEqual(before);
});

test('an opened step moves out from under its panel', async ({ app, workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await app.open('/?view=workflow');

  await canvas.select('Assemble');

  const region = panel.region('Assemble');
  await expect(region).toBeVisible();
  await expect
    .poll(async () => {
      const [step, side] = await Promise.all([canvas.box('Assemble'), region.boundingBox()]);
      return side !== null && step.x + step.width <= side.x;
    })
    .toBe(true);
});

test('one Undo takes back a row of moves with the arrow keys', async ({ app, workflowPage }) => {
  const { canvas } = workflowPage;
  await app.open('/?view=workflow');
  const before = await canvas.offset('Depth', 'Script');
  await canvas.press('Depth', 'ArrowDown', 3);
  expect(await canvas.offset('Depth', 'Script')).not.toEqual(before);

  await canvas.undo();

  expect(await canvas.offset('Depth', 'Script')).toEqual(before);
  await expect(canvas.undoButton).toBeDisabled();
});

test('a new video from a changed workflow starts with a clean editor', async ({
  app,
  workflowPage,
  api,
}) => {
  const { canvas, panel } = workflowPage;
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1&view=workflow');
  await workflowPage.setInstructions('Script', 'Short.');

  await workflowPage.run();

  await expect.poll(() => api.jobs.latest).toBe('job-2');
  await expect(workflowPage.runButton).toBeHidden();
  await expect(panel.region('Script')).toBeHidden();
  api.jobs.finish('job-2');
  await expect(workflowPage.runButton).toBeVisible();
  await expect(canvas.undoButton).toBeDisabled();
});

test('the keyboard cannot change the graph of a running job', async ({
  app,
  page,
  videoPage,
  workflowPage,
  api,
}) => {
  const { canvas } = workflowPage;
  api.jobs.add(aJob({ status: 'failed' }));
  await app.open('/?job=job-1&view=workflow');
  await canvas.press('Depth', 'Delete');
  await expect(canvas.step('Depth')).toBeHidden();
  await app.show('Video');
  await videoPage.actions.retry();
  await app.show('Workflow');
  await expect(canvas.step('Voice')).toBeVisible();
  await expect(canvas.addButton).toBeHidden();

  await canvas.press('Voice', 'Delete');
  await page.keyboard.press('ControlOrMeta+z');

  await expect(canvas.step('Voice')).toBeVisible();
  await expect(canvas.step('Depth')).toBeHidden();
});

test('a critic without a script cannot send its notes back', async ({ app, workflowPage }) => {
  const { canvas, library, panel } = workflowPage;
  await app.open('/?view=workflow');
  await canvas.add();
  await library.pick('Critic');
  await expect(panel.sendNotesBack()).toBeEnabled();

  await panel.choice('Script').selectOption('Not connected');

  await expect(panel.sendNotesBack()).toBeDisabled();
});
