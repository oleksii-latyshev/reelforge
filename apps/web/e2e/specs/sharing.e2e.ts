import { readFile } from 'node:fs/promises';
import { aWorkflow } from '../data/builders';
import { expect, test } from '../fixtures';

test.beforeEach(async ({ app, workflowPage }) => {
  await app.open('/?view=workflow');
  await workflowPage.openWorkflows();
});

test('the workflow is exported as a file without a topic', async ({ workflowPage }) => {
  const download = await workflowPage.dialog.exportFile();

  expect(download.suggestedFilename()).toBe('explainer-reel.workflow.json');
  const file = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(file).toEqual(aWorkflow());
  await expect(workflowPage.dialog.said).toHaveText('Exported to your downloads.');
});

test('the workflow is copied as JSON', async ({ page, context, workflowPage }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);

  await workflowPage.dialog.copyJson();

  await expect(workflowPage.dialog.said).toHaveText('Copied as JSON.');
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  expect(JSON.parse(copied)).toEqual(aWorkflow());
});

test('an imported file opens on the canvas', async ({ workflowPage, api }) => {
  const file = JSON.stringify(aWorkflow({ name: 'From a friend' }));

  await workflowPage.dialog.importFile('friend.workflow.json', file);

  await expect(workflowPage.dialog.root).toBeHidden();
  await expect(workflowPage.name).toHaveText('From a friend');
  await expect(workflowPage.text('Not saved')).toBeVisible();
  expect(api.workflows.imported).toEqual([file]);
});

test('a bad file says what is wrong and keeps the canvas', async ({ workflowPage, api }) => {
  api.expectFailedRequest('/api/workflows/import');

  await workflowPage.dialog.importFile('broken.json', 'not json');

  await expect(workflowPage.dialog.alert).toHaveText(
    'This file is not JSON, so it is not a workflow. Choose a file exported by Reelforge.',
  );
  await expect(workflowPage.name).toHaveText('Explainer reel');
});
