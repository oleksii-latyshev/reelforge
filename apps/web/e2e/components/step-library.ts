import type { Page } from '@playwright/test';

export class StepLibrary {
  constructor(private readonly page: Page) {}

  get region() {
    return this.page.getByRole('region', { name: /^Add a step/ });
  }

  get search() {
    return this.region.getByRole('searchbox', { name: 'Search steps' });
  }

  entry(title: string) {
    return this.region.getByRole('button', { name: new RegExp(`^${title}`) });
  }

  async pick(title: string): Promise<void> {
    await this.entry(title).click();
  }
}
