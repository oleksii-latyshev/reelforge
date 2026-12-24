import { expect, test } from '../fixtures';

test.beforeEach(async ({ app }) => {
  await app.open('/?view=workflow');
});

test('a deleted step comes back with undo and goes again with redo', async ({ workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await canvas.select('Depth');

  await panel.deleteStepButton.click();

  await expect(canvas.said).toHaveText('Depth deleted. Undo brings it back.');
  await expect(canvas.step('Depth')).toBeHidden();
  await expect(workflowPage.text('It cannot run yet: Motion needs Depth.')).toBeVisible();

  await canvas.undo();

  await expect(canvas.step('Depth')).toBeVisible();
  await expect(canvas.undoButton).toBeDisabled();

  await canvas.redo();

  await expect(canvas.step('Depth')).toBeHidden();
  await expect(canvas.redoButton).toBeDisabled();
});

test('the keyboard deletes a step, undoes and redoes', async ({ page, workflowPage }) => {
  const { canvas } = workflowPage;

  await canvas.press('Depth', 'Delete');

  await expect(canvas.step('Depth')).toBeHidden();

  await page.keyboard.press('ControlOrMeta+z');

  await expect(canvas.step('Depth')).toBeVisible();

  await page.keyboard.press('ControlOrMeta+Shift+z');

  await expect(canvas.step('Depth')).toBeHidden();
});

test('in a text field Command-Z does not undo the graph', async ({ page, workflowPage }) => {
  const { canvas, library, panel } = workflowPage;
  await canvas.press('Depth', 'Delete');
  await canvas.add();
  await library.search.fill('rev');

  await page.keyboard.press('ControlOrMeta+z');

  await expect(library.search).toHaveValue('');
  await expect(canvas.step('Depth')).toBeHidden();

  await canvas.select('Script');
  await panel.textbox('Your instructions').focus();
  await page.keyboard.press('ControlOrMeta+z');
  await page.keyboard.type('Short.');

  await expect(panel.textbox('Your instructions')).toHaveValue('Short.');
  await expect(canvas.step('Depth')).toBeHidden();
});

test('a step dragged with the mouse stays there and can be undone', async ({ workflowPage }) => {
  const { canvas } = workflowPage;
  const start = await canvas.offset('Voice', 'Script');

  await canvas.drag('Voice', { x: 0, y: 100 });

  await expect
    .poll(async () => (await canvas.offset('Voice', 'Script')).y)
    .toBeGreaterThan(start.y + 60);
  await expect(workflowPage.text('Not saved')).toBeVisible();

  await canvas.undo();

  await expect.poll(() => canvas.offset('Voice', 'Script')).toEqual(start);
  await expect(workflowPage.text('Built in')).toBeVisible();
});

test('the canvas zooms in and out and Fit shows it as at first', async ({ workflowPage }) => {
  const { canvas } = workflowPage;
  await expect(canvas.zoomLevel).toHaveText('85%');
  const { width } = await canvas.box('Script');

  await canvas.zoom('Zoom in');

  await expect(canvas.zoomLevel).toHaveText('102%');
  await expect.poll(async () => (await canvas.box('Script')).width).toBeGreaterThan(width);

  await canvas.zoom('Zoom out');
  await canvas.zoom('Zoom out');

  await expect(canvas.zoomLevel).toHaveText('71%');

  await canvas.zoom('Fit');

  await expect(canvas.zoomLevel).toHaveText('85%');
});

test('Enter opens a step and Escape closes it', async ({ page, workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await canvas.press('Voice', 'Enter');
  await expect(panel.region('Voice').getByRole('heading', { name: 'Voice' })).toBeFocused();

  await page.keyboard.press('Escape');

  await expect(panel.region('Voice')).toBeHidden();
  await expect(canvas.step('Voice')).toBeFocused();
});

test('a moved step goes back into place with Tidy up', async ({ workflowPage }) => {
  const { canvas } = workflowPage;
  await canvas.press('Voice', 'ArrowUp', 16);
  await expect
    .poll(async () => (await canvas.top('Voice')) < (await canvas.top('Keyframes')))
    .toBe(true);

  await canvas.tidyUp();

  await expect
    .poll(async () => (await canvas.top('Voice')) > (await canvas.top('Keyframes')))
    .toBe(true);
});

test('the canvas fills the screen, stays editable and comes back', async ({
  page,
  workflowPage,
}) => {
  const { canvas, panel } = workflowPage;
  await canvas.fullScreenButton.click();

  await expect(canvas.exitFullScreenButton).toBeVisible();
  expect(await canvas.graph.boundingBox()).toEqual({ x: 0, y: 0, ...page.viewportSize() });

  await canvas.select('Depth');
  await panel.deleteStepButton.click();
  await expect(canvas.step('Depth')).toBeHidden();

  await canvas.exitFullScreenButton.click();

  await expect(canvas.fullScreenButton).toBeVisible();
});

test('leaving the full screen with the browser brings the button back', async ({
  page,
  workflowPage,
}) => {
  const { canvas } = workflowPage;
  await canvas.fullScreenButton.click();
  await expect(canvas.exitFullScreenButton).toBeVisible();

  await page.evaluate(() => document.exitFullscreen());

  await expect(canvas.fullScreenButton).toBeVisible();
});

test('another workflow is fitted to the canvas when it opens', async ({ workflowPage }) => {
  const { canvas, dialog } = workflowPage;
  await workflowPage.openWorkflows();
  await dialog.openWorkflow('Explainer with both critics');
  await expect(canvas.step('Frame critic')).toBeVisible();
  const opened = await canvas.step('Frame critic').boundingBox();

  await canvas.zoom('Fit');

  expect(await canvas.step('Frame critic').boundingBox()).toEqual(opened);
});
