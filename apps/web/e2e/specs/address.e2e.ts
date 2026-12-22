import { aDoneJob, aJob, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

test('?job= opens that job, and a reload keeps it', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1');
  await expect(app.title).toHaveText(TOPIC);

  await app.reload();

  await expect(videoPage.result).toBeVisible();
  expect(app.address).toBe('?job=job-1');
});

test('an unknown job shows the reason over an empty form', async ({ app, videoPage, api }) => {
  api.expectFailedRequest('/api/jobs/gone');

  await app.open('/?job=gone');

  await expect(videoPage.actions.alert).toHaveText('This job does not exist. Start a new video.');
  await expect(videoPage.topic).toBeVisible();
  await expect.poll(() => app.address).toBe('');
});

test('the tab is kept in the address and after a reload', async ({ app, workflowPage, api }) => {
  api.jobs.add(aJob());
  await app.open('/?job=job-1');

  await app.show('Workflow');

  await expect.poll(() => app.address).toBe('?job=job-1&view=workflow');

  await app.reload();

  await expect(app.tab('Workflow')).toHaveAttribute('aria-pressed', 'true');
  await expect(workflowPage.canvas.step('Script')).toBeVisible();

  await app.show('Video');

  await expect.poll(() => app.address).toBe('?job=job-1');
});

test('a submitted topic puts the job in the address', async ({ app, videoPage }) => {
  await app.open();

  await videoPage.generate(TOPIC);

  await expect.poll(() => app.address).toBe('?job=job-1');
});

test('?workflow= opens the saved workflow and survives a reload', async ({
  app,
  videoPage,
  workflowPage,
  api,
}) => {
  api.saved.add('Night reel');
  await app.open('/?workflow=saved-1&view=workflow');
  await expect(workflowPage.name).toHaveText('Night reel');

  await app.reload();

  await expect(workflowPage.name).toHaveText('Night reel');
  expect(app.address).toBe('?workflow=saved-1&view=workflow');

  await app.show('Video');

  await expect(videoPage.topic).toBeVisible();
  await expect(workflowPage.text('It runs your workflow “Night reel”.')).toBeVisible();
});

test('a workflow that is not saved any more says so and opens the built-in one', async ({
  app,
  workflowPage,
  api,
}) => {
  api.expectFailedRequest('/api/workflows/gone');

  await app.open('/?workflow=gone&view=workflow');

  await expect(workflowPage.actions.alert).toHaveText('This workflow is not saved any more.');
  await expect(workflowPage.name).toHaveText('Explainer reel');
});
