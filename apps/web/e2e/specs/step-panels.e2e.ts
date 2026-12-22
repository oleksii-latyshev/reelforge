import { expect, test } from '../fixtures';

test.beforeEach(async ({ app }) => {
  await app.open('/?view=workflow');
});

test('Escape closes the step library without adding a step', async ({ page, workflowPage }) => {
  const { canvas, library } = workflowPage;
  await canvas.add();
  await expect(library.search).toBeFocused();

  await page.keyboard.press('Escape');

  await expect(library.region).toBeHidden();
  await expect(workflowPage.text('Not saved')).toBeHidden();
});

test('between two steps the library offers no note', async ({ workflowPage }) => {
  const { canvas, library } = workflowPage;
  await canvas.add();
  await expect(library.entry('Note')).toBeVisible();
  await workflowPage.panel.close();

  await canvas.addBetween('Script', 'Keyframes');

  await expect(library.entry('Review')).toBeVisible();
  await expect(library.entry('Note')).toBeHidden();
});

test('one Undo takes back everything typed into a setting', async ({ workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await canvas.select('Script');
  const instructions = panel.textbox('Your instructions');
  await instructions.pressSequentially('Be brief.');
  await expect(instructions).toHaveValue('Be brief.');

  await canvas.undo();

  await expect(instructions).toHaveValue('');
  await expect(canvas.undoButton).toBeDisabled();
});

test('a pass score is kept and sent as a number', async ({ workflowPage, api }) => {
  const { canvas, library, panel } = workflowPage;
  await canvas.add();
  await library.pick('Critic');

  await panel.choice('Pass score').selectOption('9 of 10');

  await expect(panel.choice('Pass score')).toHaveValue('9');
  await expect
    .poll(() => api.workflows.checked.at(-1)?.nodes.find(({ type }) => type === 'agent')?.params)
    .toMatchObject({ pass_score: 9 });
});
