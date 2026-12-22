import { test as base, expect, type Page } from '@playwright/test';
import { App } from '../pages/app';
import { VideoPage } from '../pages/video-page';
import { WorkflowPage } from '../pages/workflow-page';
import { FakeApi } from './api/fake-api';
import { startServer } from './api/server';

type Fixtures = {
  api: FakeApi;
  app: App;
  videoPage: VideoPage;
  workflowPage: WorkflowPage;
};

function watchErrors(page: Page, api: FakeApi): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    const { url } = message.location();
    if (api.expectedFailures.some((path) => url.includes(path))) return;
    errors.push(`${message.text()} ${url}`);
  });
  return errors;
}

export const test = base.extend<Fixtures & { server: string }>({
  api: async ({ browserName: _ }, provide) => {
    await provide(new FakeApi());
  },
  server: async ({ api }, provide) => {
    const server = await startServer(api);
    await provide(server.url);
    await server.close();
    expect(api.unhandled, 'requests the fake API does not handle').toEqual([]);
  },
  baseURL: async ({ server }, provide) => {
    await provide(server);
  },
  page: async ({ page, api }, provide) => {
    const errors = watchErrors(page, api);
    await provide(page);
    expect(errors, 'errors in the page').toEqual([]);
  },
  app: async ({ page }, provide) => {
    await provide(new App(page));
  },
  videoPage: async ({ page }, provide) => {
    await provide(new VideoPage(page));
  },
  workflowPage: async ({ page }, provide) => {
    await provide(new WorkflowPage(page));
  },
});

export { expect };
