import type { Page } from '@playwright/test';

export class App {
  constructor(private readonly page: Page) {}

  get title() {
    return this.page.getByRole('heading', { level: 1 });
  }

  get address() {
    const { search } = new URL(this.page.url());
    return search;
  }

  tab(name: 'Video' | 'Workflow') {
    return this.page
      .getByRole('group', { name: 'View' })
      .getByRole('button', { name, exact: true });
  }

  async open(address = '/'): Promise<void> {
    await this.page.goto(address);
  }

  async show(name: 'Video' | 'Workflow'): Promise<void> {
    await this.tab(name).click();
  }

  async reload(): Promise<void> {
    await this.page.reload();
  }

  async scrollsSideways(): Promise<boolean> {
    return this.page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement;
      return scrollWidth > clientWidth;
    });
  }

  async handled(path: string, release: () => void): Promise<void> {
    const response = this.page.waitForResponse((answer) => answer.url().endsWith(path));
    release();
    await (await response).finished();
    await this.page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
  }

  async tryToClose() {
    const asked = this.page.waitForEvent('dialog');
    await this.page.close({ runBeforeUnload: true });
    const dialog = await asked;
    const kind = dialog.type();
    await dialog.dismiss();
    return kind;
  }
}
