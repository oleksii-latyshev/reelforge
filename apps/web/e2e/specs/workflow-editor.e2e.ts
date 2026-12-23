import { TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

test.beforeEach(async ({ app }) => {
  await app.open('/?view=workflow');
});

test('a changed setting shows as not saved and can be discarded', async ({ workflowPage }) => {
  await expect(workflowPage.text('Built in')).toBeVisible();

  await workflowPage.setInstructions('Script', 'End with a question.');

  await expect(workflowPage.text('Not saved')).toBeVisible();
  await expect(workflowPage.text('Changed. Press Run to make a new video with it.')).toBeVisible();

  await workflowPage.discard();

  await expect(workflowPage.panel.textbox('Your instructions')).toHaveValue('');
  await expect(workflowPage.text('Built in')).toBeVisible();
  await expect(workflowPage.discardButton).toBeHidden();
});

test('a cloud model without its key cannot be chosen', async ({ workflowPage }) => {
  await workflowPage.canvas.select('Keyframes');

  await expect(workflowPage.panel.provider(/klein/)).toBeChecked();
  await expect(workflowPage.panel.provider(/^fal/)).toBeDisabled();
  await expect(workflowPage.text(/Needs FAL_KEY\./)).toBeVisible();
});

test('a ready style is written into the style and the full prompt', async ({ workflowPage }) => {
  await workflowPage.canvas.select('Keyframes');

  await workflowPage.panel.style('Watercolor').click();

  await expect(workflowPage.panel.style('Watercolor')).toHaveAttribute('aria-pressed', 'true');
  await expect(workflowPage.panel.textbox('Style')).toHaveValue(/watercolor/i);
  await expect(workflowPage.panel.region('Keyframes')).toContainText(/watercolor.*vertical/i);
});

test('the step library searches and adds a step joined to what it needs', async ({
  workflowPage,
}) => {
  const { canvas, library } = workflowPage;
  await canvas.add();
  await expect(library.search).toBeFocused();
  await expect(library.entry('Topic')).toBeHidden();
  await library.search.fill('nothing like this');
  await expect(library.region.getByRole('status')).toHaveText('No step like this.');
  await library.search.fill('pauses the run');

  await library.search.press('Enter');

  await expect(canvas.said).toHaveText('Review added.');
  await expect(canvas.step('Review')).toBeVisible();
  await expect(canvas.connection('script', 'review')).toBeAttached();
  await expect(workflowPage.panel.region('Review')).toBeVisible();
});

test('a step added between two steps is joined to both', async ({ workflowPage }) => {
  const { canvas, library } = workflowPage;
  await canvas.addBetween('Script', 'Keyframes');
  await expect(library.region).toContainText('Between Script and Keyframes.');

  await library.pick('Review');

  await expect(canvas.connection('script', 'review')).toBeAttached();
  await expect(canvas.connection('review', 'keyframes')).toBeAttached();
});

test('a deleted connection is reported and can be drawn again by dragging', async ({
  workflowPage,
}) => {
  const { canvas } = workflowPage;

  await canvas.disconnect('Voice', 'Subtitles');

  await expect(canvas.said).toHaveText('Connection deleted. Undo brings it back.');
  await expect(canvas.connection('voice', 'subtitles')).not.toBeAttached();
  await expect(workflowPage.text('It cannot run yet: Subtitles needs Voice.')).toBeVisible();
  await expect(canvas.step('Subtitles')).toContainText('Needs Voice');

  await canvas.connect('Voice', 'Subtitles');

  await expect(canvas.connection('voice', 'subtitles')).toBeAttached();
  await expect(canvas.step('Subtitles')).not.toContainText('Needs Voice');
});

test('an input can be disconnected and connected from the step panel', async ({ workflowPage }) => {
  const { canvas, panel } = workflowPage;
  await canvas.select('Subtitles');

  await panel.choice('Audio').selectOption('Not connected');

  await expect(canvas.connection('voice', 'subtitles')).not.toBeAttached();
  await expect(panel.region('Subtitles')).toContainText('Choose a step to get it from.');

  await panel.choice('Audio').selectOption('Voice');

  await expect(canvas.connection('voice', 'subtitles')).toBeAttached();
});

test('an available cloud model is chosen, noted and sent with the run', async ({
  app,
  videoPage,
  workflowPage,
  api,
}) => {
  const { canvas, panel } = workflowPage;
  const note = 'In the cloud with your key: Voice (ElevenLabs). The rest runs on this Mac.';
  api.workflows.makeAvailable('elevenlabs');
  await app.reload();
  await canvas.select('Voice');

  await panel.provider(/^ElevenLabs/).check();

  await expect(panel.provider(/^ElevenLabs/)).toHaveAccessibleName(/Verified live/);
  await expect(canvas.step('Voice')).toContainText('Cloud · ElevenLabs');
  await expect(workflowPage.text(note)).toBeVisible();

  await app.show('Video');

  await expect(workflowPage.text(note)).toBeVisible();

  await videoPage.generate(TOPIC);

  await expect(app.title).toHaveText(TOPIC);
  expect(api.jobs.requests[0]?.workflow?.nodes).toContainEqual(
    expect.objectContaining({ id: 'voice', params: { provider: 'elevenlabs' } }),
  );
});

test('a note is written, listed on the canvas and deleted', async ({ workflowPage }) => {
  const { canvas, library, panel } = workflowPage;
  await canvas.add();
  await library.pick('Note');
  await expect(canvas.said).toHaveText('Note added.');
  await expect(panel.textbox('Text')).toBeFocused();

  await panel.textbox('Text').fill('Try a softer voice');

  await expect(canvas.note('Try a softer voice')).toBeVisible();

  await panel.deleteNote();

  await expect(canvas.note('Try a softer voice')).toBeHidden();
  await expect(canvas.said).toHaveText('Note deleted. Undo brings it back.');
});

test('a critic scores with a pass score and sends notes back in a loop', async ({
  workflowPage,
  api,
}) => {
  const { canvas, library, panel } = workflowPage;
  await canvas.add();
  await library.pick('Critic');
  await expect(canvas.said).toHaveText('Critic added.');
  await panel.choice('Pass score').selectOption('9 of 10');

  await panel.sendNotesBack().check();

  await expect(panel.choice('Most rounds')).toHaveValue('3');
  await expect(canvas.graph).toContainText('Up to 3 rounds');

  await panel.choice('Most rounds').selectOption('1');

  await expect(canvas.graph).toContainText('Up to 1 round');
  await expect
    .poll(() => api.workflows.checked.at(-1)?.edges.find((edge) => edge.max_rounds === 1))
    .toEqual({ from: 'agent.notes', to: 'script.notes', max_rounds: 1 });
});

test('running without a topic asks for one, then sends the edited workflow', async ({
  app,
  workflowPage,
  api,
}) => {
  const { panel } = workflowPage;
  await workflowPage.setInstructions('Script', 'End with a question.');
  await workflowPage.run();
  await expect(panel.textbox('What the video explains')).toBeFocused();
  await expect(workflowPage.text('Enter a topic, then press Run.')).toBeVisible();
  await panel.textbox('What the video explains').fill(TOPIC);

  await workflowPage.run();

  await expect(app.title).toHaveText(TOPIC);
  expect(api.jobs.requests).toEqual([
    {
      topic: TOPIC,
      workflow: expect.objectContaining({
        nodes: expect.arrayContaining([
          expect.objectContaining({
            id: 'script',
            params: { provider: 'ollama', instructions: 'End with a question.' },
          }),
        ]),
      }),
    },
  ]);
});
