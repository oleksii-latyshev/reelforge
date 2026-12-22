import { aDoneJob } from '../data/builders';
import { expect, test } from '../fixtures';
import type { WorkflowPage } from '../pages/workflow-page';

test.use({ viewport: { width: 375, height: 812 } });

async function sheetPlace(workflowPage: WorkflowPage, title: string) {
  const graph = await workflowPage.canvas.graph.boundingBox();
  const sheet = await workflowPage.panel.region(title).boundingBox();
  if (!graph || !sheet) throw new Error('The canvas or the sheet is not on screen');
  return {
    fullWidth: Math.abs(sheet.width - graph.width) <= 2,
    atBottom: Math.abs(sheet.y + sheet.height - (graph.y + graph.height)) <= 2,
    leavesGraphAbove: sheet.y - graph.y >= graph.height * 0.35,
  };
}

const BOTTOM_SHEET = { fullWidth: true, atBottom: true, leavesGraphAbove: true };

test('a step opens as a bottom sheet whose controls work', async ({ app, workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await app.open('/?view=workflow');

  await canvas.select('Script');

  await expect.poll(() => sheetPlace(workflowPage, 'Script')).toEqual(BOTTOM_SHEET);
  await panel.textbox('Your instructions').fill('Short.');
  await expect(workflowPage.text('Not saved')).toBeVisible();
  await panel.deleteStepButton.click();
  await expect(canvas.step('Script')).toBeHidden();
});

test('the step library opens as a bottom sheet that adds steps', async ({ app, workflowPage }) => {
  const { canvas, library } = workflowPage;
  await app.open('/?view=workflow');

  await canvas.add();

  await expect.poll(() => sheetPlace(workflowPage, 'Add a step or a note')).toEqual(BOTTOM_SHEET);
  await library.pick('Review');
  await expect(canvas.said).toHaveText('Review added.');
});

test('steps cannot be dragged or connected by hand', async ({ app, workflowPage }) => {
  const { canvas } = workflowPage;
  await app.open('/?view=workflow');
  await expect(canvas.step('Script')).toBeVisible();
  const start = await canvas.offset('Script', 'Topic');
  const before = await canvas.box('Script');

  await canvas.drag('Script', { x: -40, y: 80 });

  await expect.poll(async () => (await canvas.box('Script')).y).toBeGreaterThan(before.y + 40);
  expect(await canvas.offset('Script', 'Topic')).toEqual(start);
  await expect(canvas.connectionButtons).toHaveCount(0);
  await expect(workflowPage.text('Built in')).toBeVisible();
});

test('neither screen scrolls sideways', async ({ app, videoPage, workflowPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1');
  await expect(videoPage.result).toBeVisible();

  expect(await app.scrollsSideways()).toBe(false);

  await app.show('Workflow');
  await expect(workflowPage.canvas.step('Script')).toBeVisible();

  expect(await app.scrollsSideways()).toBe(false);
});
