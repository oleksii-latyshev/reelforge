import { aDoneJob, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

test('a batch of three is queued and listed, and the form stays', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.mode('Several topics').click();
  await expect(videoPage.queueButton).toHaveText('Queue videos');
  await videoPage.topics.fill('Tides\n\n  Comets ');
  await videoPage.topics.press('End');
  await videoPage.topics.press('Enter');
  await videoPage.topics.pressSequentially('Moss');
  await expect(videoPage.queueButton).toHaveText('Queue 3 videos');

  await videoPage.queueButton.click();

  await expect(videoPage.queuedStatus).toHaveText(
    '3 videos are queued. They run one after another.',
  );
  expect(api.jobs.batches).toEqual([{ topics: ['Tides', 'Comets', 'Moss'] }]);
  await expect(videoPage.topics).toHaveValue('');
  await expect(app.title).toHaveText('New video');
  await expect(videoPage.videos.getByRole('listitem')).toHaveText([
    'MossQueued',
    'CometsQueued',
    'TidesQueued',
  ]);
});

test('a too long line is named and nothing is sent', async ({ app, videoPage, api }) => {
  await app.open();

  await videoPage.queue(`Tides\n\nComets\n${'a'.repeat(201)}`);

  await expect(videoPage.topics).toBeFocused();
  await expect(videoPage.topics).toHaveAttribute('aria-invalid', 'true');
  await expect(videoPage.topics).toHaveAccessibleDescription(
    /Line 4 is longer than 200 characters. Shorten it./,
  );
  expect(api.jobs.batches).toEqual([]);
});

test('the typed topics survive a visit to the workflow', async ({ app, videoPage }) => {
  await app.open();
  await videoPage.mode('Several topics').click();
  await videoPage.topics.fill(TOPIC);

  await app.show('Workflow');
  await app.show('Video');

  await expect(videoPage.topics).toHaveValue(TOPIC);
});

test('a video is opened from the list', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open();
  await expect(videoPage.video(TOPIC)).toContainText('Done');

  await videoPage.video(TOPIC).click();

  await expect(app.title).toHaveText(TOPIC);
  await expect(videoPage.result).toBeVisible();
  await expect.poll(() => app.address).toBe('?job=job-1');
});

test('a queued or running job can be left for the form and keeps going', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  api.jobs.step(api.jobs.latest, 'script', { status: 'running' });
  await expect(videoPage.status).toHaveText('Writing the script');

  await videoPage.actions.startOver();

  await expect(app.title).toHaveText('New video');
  await expect(videoPage.video(TOPIC)).toContainText('Running');
});

test('the list picks up new videos while it is on screen', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open();
  await expect(videoPage.videos.getByRole('listitem')).toHaveCount(1);

  api.jobs.add(aDoneJob({ id: 'job-2', topic: 'Tides' }));

  await expect(videoPage.video('Tides')).toBeVisible({ timeout: 8000 });
});
