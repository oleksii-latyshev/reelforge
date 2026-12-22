import { aDoneJob, TOPIC } from '../data/builders';
import { expect, test } from '../fixtures';

const ERROR = 'Ollama is not running. Start it and press Retry.';

test('a failed step shows its message and Retry resumes the job', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  api.jobs.fail(id, 'voice', ERROR);
  await expect(videoPage.status).toHaveText('Voice step failed');
  await expect(videoPage.actions.alert).toHaveText(ERROR);
  await expect(videoPage.step('Voice')).toContainText('Failed');

  await videoPage.actions.retry();

  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
  await expect(videoPage.actions.alert).toBeHidden();
  expect(api.jobs.retried).toEqual([id]);

  api.jobs.step(id, 'voice', { status: 'running' });

  await expect(videoPage.status).toHaveText('Recording the voice-over');
});

test('a refused retry says why and keeps the failure', async ({ app, videoPage, api }) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  api.jobs.fail(id, 'voice', ERROR);
  api.refuseOnce(`/api/jobs/${id}/retry`, 409, 'job_not_retryable', 'Only a failed job.');

  await videoPage.actions.retry();

  await expect(videoPage.actions.alert).toHaveText(['Only a failed job.', ERROR]);
  await expect(videoPage.actions.retryButton).toBeVisible();
});

test('a lost stream tells the user to check the API and reload', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  await expect.poll(() => api.jobs.following(id)).toBe(1);
  api.expectFailedRequest('/events');

  api.jobs.loseStream(id);

  await expect(videoPage.actions.alert).toHaveText(
    'Lost the connection to the API. Check that it is running, then reload the page.',
  );
});

test('a dropped stream reconnects and catches up without a message', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  await expect.poll(() => api.jobs.following(id)).toBe(1);

  api.jobs.dropStream(id);
  api.jobs.step(id, 'script', { status: 'running' });

  await expect(videoPage.status).toHaveText('Writing the script');
  await expect.poll(() => api.jobs.following(id)).toBe(1);

  api.jobs.step(id, 'voice', { status: 'running' });
  api.jobs.step(id, 'script', { status: 'done' });

  await expect(videoPage.status).toHaveText('Recording the voice-over');
  await expect(videoPage.actions.alert).toBeHidden();
});

test('a waiting job asks for approval and goes on once approved', async ({
  app,
  videoPage,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  api.jobs.step(id, 'script', { status: 'waiting' });
  api.jobs.status(id, 'waiting');
  await expect(videoPage.status).toHaveText('The script waits for your review');
  await expect(videoPage.step('Script')).toContainText('Needs your review');
  await expect(videoPage.progress).toContainText('Read the scenes below.');

  await videoPage.actions.approve();

  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
  await expect(videoPage.actions.approveButton).toBeHidden();
  expect(api.jobs.approved).toEqual([id]);
});

test('a finished job without a video offers only a new one', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob({ video: null }));

  await app.open('/?job=job-1');

  await expect(videoPage.status).toHaveText('Finished. This workflow makes no video.');
  await expect(videoPage.result).toBeHidden();
  await expect(videoPage.actions.newVideoButton).toBeVisible();
});

test('a second click on Retry waits for the first request', async ({
  app,
  videoPage,
  page,
  api,
}) => {
  await app.open();
  await videoPage.generate(TOPIC);
  await expect(videoPage.progress).toBeVisible();
  const id = api.jobs.latest;
  api.jobs.fail(id, 'voice', ERROR);
  await expect(videoPage.actions.retryButton).toBeVisible();
  const held = Promise.withResolvers<void>();
  await page.route('**/retry', async (route) => {
    await held.promise;
    await route.continue();
  });

  await videoPage.actions.retryButton.dblclick();
  held.resolve();

  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
  expect(api.jobs.retried).toEqual([id]);
});
