import { aDrawnScene, aScene, TOPIC, VIDEO } from '../data/builders';
import { expect, test } from '../fixtures';

test('an empty topic is not sent and says what to do', async ({ app, videoPage, api }) => {
  await app.open();

  await videoPage.generateButton.click();

  await expect(videoPage.topic).toBeFocused();
  await expect(videoPage.topic).toHaveAccessibleDescription(/Enter a topic to make a video about/);
  await expect(videoPage.topic).toHaveAttribute('aria-invalid', 'true');
  expect(api.jobs.requests).toEqual([]);
});

test('Enter sends the trimmed topic with no workflow', async ({ app, videoPage, api }) => {
  await app.open();
  await videoPage.topic.fill(`  ${TOPIC}  `);

  await videoPage.topic.press('Enter');

  await expect(app.title).toHaveText(TOPIC);
  expect(api.jobs.requests).toEqual([{ topic: TOPIC }]);
  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
});

test('progress follows the events of the job until the video is ready', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.step('Script')).toContainText('Waiting');
  const id = api.jobs.latest;

  api.jobs.step(id, 'script', { status: 'running' });

  await expect(videoPage.status).toHaveText('Writing the script');
  await expect(videoPage.step('Script')).toContainText('Running');

  api.jobs.step(id, 'script', { status: 'done', seconds: 12, peak_memory_mb: 6349 });
  api.jobs.step(id, 'keyframes', { status: 'running', scenes_done: 2, scenes_total: 7 });

  await expect(videoPage.step('Script')).toContainText('Done · 12 s · 6.2 GB peak');
  await expect(videoPage.status).toHaveText('Drawing keyframes · scene 3 of 7');
  await expect(videoPage.step('Keyframes')).toContainText('scene 3 of 7');
  await expect(videoPage.bar('Keyframes')).toHaveAttribute('value', String(2 / 7));

  api.jobs.finish(id);

  await expect(videoPage.status).toHaveText('Your video is ready');
  await expect(videoPage.result).toBeVisible();
  await expect(videoPage.downloadLink).toHaveAttribute('href', `/api/jobs/${id}/files/${VIDEO}`);
});

test('keyframes appear as their scenes are drawn', async ({ app, videoPage, api }) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;

  api.jobs.scene(id, aScene(1));
  api.jobs.scene(id, aScene(2));

  await expect(videoPage.scenes.items).toHaveCount(2);
  await expect(videoPage.scenes.items.first()).toContainText('Not drawn yet');
  await expect(videoPage.scenes.regenerateButton(1)).toBeHidden();

  api.jobs.scene(id, aDrawnScene(1));

  await expect(videoPage.scenes.thumbnail(1)).toHaveAttribute('src', /scene-01\.png\?v=1$/);
  await expect(videoPage.scenes.items.nth(1)).toContainText('Not drawn yet');
});

test('a finished video can be downloaded, then a new one started', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  api.jobs.finish(api.jobs.latest);

  const download = await videoPage.download();

  expect(download.suggestedFilename()).toBe('reelforge-job-1.mp4');

  await videoPage.actions.startOver();

  await expect(app.title).toHaveText('New video');
  await expect(videoPage.topic).toHaveValue('');
  await expect.poll(() => app.address).toBe('');
});

test('says when the API is not running and keeps the topic', async ({ app, videoPage, api }) => {
  await app.open();
  await videoPage.topic.fill(TOPIC);
  api.expectFailedRequest('/api/');
  api.goDown();

  await videoPage.generateButton.click();

  await expect(videoPage.actions.alert).toHaveText(
    'The Reelforge API is not running. Start it with bun run dev and try again.',
  );
  await expect(videoPage.topic).toHaveValue(TOPIC);
});
