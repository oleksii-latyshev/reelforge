import { aDoneJob } from '../data/builders';
import { expect, test } from '../fixtures';

test('a scene is drawn again from an edited prompt', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1');
  await videoPage.scenes.edit(2);
  await expect(videoPage.scenes.prompt(2)).toBeFocused();
  await expect(videoPage.scenes.prompt(2)).toHaveValue('A small orange octopus, scene 2');
  await videoPage.scenes.prompt(2).fill('A lit reef at night');

  await videoPage.scenes.submit();

  await expect(videoPage.status).toHaveText('Waiting for the worker to start');
  await expect(videoPage.scenes.prompt(2)).toBeHidden();
  await expect(videoPage.scenes.regenerateButton(2)).toBeHidden();
  expect(api.jobs.regenerated).toEqual([
    { id: 'job-1', scene: 2, body: { image_prompt: 'A lit reef at night' } },
  ]);
});

test('Cancel closes the prompt without a request', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  await app.open('/?job=job-1');
  await videoPage.scenes.edit(1);

  await videoPage.scenes.cancel();

  await expect(videoPage.scenes.prompt(1)).toBeHidden();
  expect(api.jobs.regenerated).toEqual([]);
});

test('a refused regeneration says why and keeps the video', async ({ app, videoPage, api }) => {
  api.jobs.add(aDoneJob());
  const message = 'The video is still being made. Wait until it finishes, then try again.';
  api.refuseOnce('/api/jobs/job-1/scenes/1/regenerate', 409, 'job_still_running', message);
  await app.open('/?job=job-1');
  await videoPage.scenes.edit(1);

  await videoPage.scenes.submit();

  await expect(videoPage.actions.alert).toHaveText(message);
  await expect(videoPage.result).toBeVisible();
  await expect(videoPage.scenes.prompt(1)).toBeVisible();
});

for (const width of [1280, 375]) {
  test(`keyframes keep their 9:16 shape at ${width} px`, async ({ app, videoPage, page, api }) => {
    await page.setViewportSize({ width, height: 812 });
    api.jobs.add(aDoneJob());

    await app.open('/?job=job-1');

    await expect(videoPage.scenes.thumbnail(1)).toBeVisible();
    const box = await videoPage.scenes.thumbnail(1).boundingBox();
    expect((box?.width ?? 0) / (box?.height ?? 1)).toBeCloseTo(9 / 16, 2);
  });
}
