import { aWorkflow } from '../data/builders';
import { expect, test } from '../fixtures';

test.beforeEach(async ({ app }) => {
  await app.open('/?view=workflow');
});

test('a built-in template opens on the canvas', async ({ workflowPage }) => {
  const { dialog, canvas } = workflowPage;
  await workflowPage.openWorkflows();
  await expect(dialog.row('Explainer reel').first()).toContainText('Built in, open');

  await dialog.openWorkflow('Explainer with critic');

  await expect(dialog.root).toBeHidden();
  await expect(workflowPage.name).toHaveText('Explainer with critic');
  await expect(canvas.step('Critic')).toBeVisible();
  await expect(workflowPage.text('Not saved')).toBeVisible();
});

test('the canvas is saved under a new name', async ({ app, workflowPage, api }) => {
  const { dialog } = workflowPage;
  await workflowPage.openWorkflows();

  await dialog.saveAs('Night reel');

  await expect(dialog.said).toHaveText('Saved.');
  await expect(dialog.row('Night reel')).toContainText('Open, saved May 4, 2026');
  await expect(workflowPage.name).toHaveText('Night reel');
  await expect.poll(() => app.address).toBe('?workflow=saved-1&view=workflow');
  expect(api.saved.all.map(({ name }) => name)).toEqual(['Night reel']);
});

test('saving a changed built-in workflow asks for a name first', async ({ workflowPage }) => {
  await workflowPage.setInstructions('Script', 'Short.');

  await workflowPage.saveButton.click();

  await expect(workflowPage.dialog.name).toBeFocused();
  await expect(workflowPage.dialog.name).toHaveValue('Explainer reel');

  await workflowPage.dialog.root.press('Escape');

  await expect(workflowPage.dialog.root).toBeHidden();
  await expect(workflowPage.saveButton).toBeFocused();
});

test('Save writes the changes over the open workflow', async ({ workflowPage, api }) => {
  await workflowPage.openWorkflows();
  await workflowPage.dialog.saveAs('Night reel');
  await workflowPage.dialog.close();
  await workflowPage.setInstructions('Script', 'Short.');

  await workflowPage.saveButton.click();

  await expect(workflowPage.text('Saved')).toBeVisible();
  await expect(workflowPage.saveButton).toBeHidden();
  expect(api.saved.all).toHaveLength(1);
  expect(api.bodies('PUT', '/api/workflows/saved-1')).toHaveLength(1);
});

test('a saved workflow is renamed, duplicated and deleted', async ({ workflowPage, api }) => {
  const { dialog } = workflowPage;
  api.saved.add('Night');
  await workflowPage.openWorkflows();
  await dialog.rename('Night', 'Dusk');
  await expect(dialog.said).toHaveText('Renamed.');

  await dialog.duplicate('Dusk');

  await expect(dialog.said).toHaveText('Duplicated.');
  await expect(dialog.openButton('Dusk 2')).toBeVisible();

  await dialog.askToDelete('Dusk 2');
  await dialog.confirm('Keep');
  await expect(dialog.openButton('Dusk 2')).toBeVisible();
  await dialog.askToDelete('Dusk 2');
  await dialog.confirm('Delete');

  await expect(dialog.said).toHaveText('“Dusk 2” deleted.');
  await expect(dialog.openButton('Dusk 2')).toBeHidden();
  expect(api.saved.all.map(({ name }) => name)).toEqual(['Dusk']);
});

test('a taken name is refused when renaming', async ({ workflowPage, api }) => {
  const { dialog } = workflowPage;
  api.saved.add('Night');
  api.saved.add('Day');
  api.expectFailedRequest('/api/workflows/saved-2');
  await workflowPage.openWorkflows();

  await dialog.rename('Day', 'Night');

  await expect(dialog.alert).toHaveText("Another workflow is called 'Night'. Choose another name.");
  expect(api.saved.all.map(({ name }) => name)).toEqual(['Night', 'Day']);
});

test('deleting the open workflow keeps it on the canvas as not saved', async ({
  workflowPage,
  api,
}) => {
  const { dialog } = workflowPage;
  api.saved.add('Night', aWorkflow({ name: 'Night' }));
  await workflowPage.openWorkflows();
  await dialog.openWorkflow('Night');
  await expect(workflowPage.name).toHaveText('Night');
  await workflowPage.openWorkflows();
  await dialog.askToDelete('Night');

  await dialog.confirm('Delete');
  await dialog.close();

  await expect(workflowPage.name).toHaveText('Night');
  await expect(workflowPage.text('Not saved')).toBeVisible();
});

test.describe('leaving unsaved changes', () => {
  test.beforeEach(async ({ workflowPage, api }) => {
    api.saved.add('Night');
    await workflowPage.openWorkflows();
    await workflowPage.dialog.openWorkflow('Night');
    await workflowPage.setInstructions('Script', 'Short.');
    await workflowPage.openWorkflows();
    await workflowPage.dialog.openWorkflow('Explainer reel');
  });

  test('Cancel stays on the changed workflow', async ({ workflowPage }) => {
    await expect(workflowPage.leave.root).toContainText('Without saving they are lost.');

    await workflowPage.leave.choose('Cancel');

    await expect(workflowPage.leave.root).toBeHidden();
    await expect(workflowPage.name).toHaveText('Night');
    await expect(workflowPage.text('Not saved')).toBeVisible();
  });

  test('Do not save goes on and drops the changes', async ({ workflowPage, api }) => {
    await workflowPage.leave.choose('Do not save');

    await expect(workflowPage.name).toHaveText('Explainer reel');
    await expect(workflowPage.text('Built in')).toBeVisible();
    expect(api.bodies('PUT', '/api/workflows/saved-1')).toEqual([]);
  });

  test('Save keeps the changes, then goes on', async ({ workflowPage, api }) => {
    await workflowPage.leave.choose('Save');

    await expect(workflowPage.name).toHaveText('Explainer reel');
    expect(api.bodies('PUT', '/api/workflows/saved-1')).toHaveLength(1);
  });
});

test.describe('replacing unsaved changes from elsewhere', () => {
  test.beforeEach(async ({ workflowPage }) => {
    await workflowPage.setInstructions('Script', 'Short.');
    await workflowPage.openWorkflows();
  });

  test('a template asks first', async ({ workflowPage }) => {
    await workflowPage.dialog.openWorkflow('Explainer with critic');

    await expect(workflowPage.leave.root).toBeVisible();
    await expect(workflowPage.name).toHaveText('Explainer reel');

    await workflowPage.leave.choose('Do not save');

    await expect(workflowPage.name).toHaveText('Explainer with critic');
  });

  test('an imported file asks first', async ({ workflowPage }) => {
    const file = JSON.stringify(aWorkflow({ name: 'From a friend' }));

    await workflowPage.dialog.importFile('friend.workflow.json', file);

    await expect(workflowPage.leave.root).toBeVisible();
    await expect(workflowPage.name).toHaveText('Explainer reel');

    await workflowPage.leave.choose('Do not save');

    await expect(workflowPage.name).toHaveText('From a friend');
  });
});

test('the browser asks before a page with unsaved changes is closed', async ({
  app,
  workflowPage,
}) => {
  await workflowPage.setInstructions('Script', 'Short.');

  const asked = await app.tryToClose();

  expect(asked).toBe('beforeunload');
});
