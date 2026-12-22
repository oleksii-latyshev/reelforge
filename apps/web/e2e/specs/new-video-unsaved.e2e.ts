import { aDoneJob, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

test.beforeEach(async ({ app, videoPage, workflowPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1&view=workflow');
  await workflowPage.setInstructions('Script', 'Short.');
  await app.show('Video');
  await videoPage.actions.startOver();
});

test('New video with unsaved changes asks first', async ({ app, workflowPage }) => {
  await expect(workflowPage.leave.root).toBeVisible();

  await workflowPage.leave.choose('Cancel');

  await expect(app.title).toHaveText(TOPIC);
  await app.show('Workflow');
  await expect(workflowPage.text('Not saved')).toBeVisible();
});

test('Do not save starts an empty form on the built-in workflow', async ({
  app,
  videoPage,
  workflowPage,
  api,
}) => {
  await workflowPage.leave.choose('Do not save');

  await expect(app.title).toHaveText('New video');
  await expect(videoPage.topic).toHaveValue('');
  await app.show('Workflow');
  await expect(workflowPage.text('Built in')).toBeVisible();
  expect(api.saved.all).toEqual([]);
});

test('Save keeps the changes as a new workflow, then starts over on the saved one', async ({
  app,
  videoPage,
  workflowPage,
  api,
}) => {
  await workflowPage.leave.choose('Save');

  await expect(videoPage.topic).toHaveValue('');
  await expect(app.title).toHaveText('New video');
  expect(api.saved.all.map(({ name }) => name)).toEqual(['Explainer reel 2']);
  await expect.poll(() => app.address).toBe('?workflow=saved-1');
  await expect(workflowPage.text('It runs your workflow “Explainer reel 2”.')).toBeVisible();
});
