import type { Page } from '@playwright/test';

export class JobActions {
  constructor(private readonly page: Page) {}

  get retryButton() {
    return this.page.getByRole('button', { name: 'Retry', exact: true });
  }

  get approveButton() {
    return this.page.getByRole('button', { name: 'Approve script' });
  }

  get newVideoButton() {
    return this.page.getByRole('button', { name: 'New video' });
  }

  get alert() {
    return this.page.getByRole('alert');
  }

  async retry(): Promise<void> {
    await this.retryButton.click();
  }

  async approve(): Promise<void> {
    await this.approveButton.click();
  }

  async startOver(): Promise<void> {
    await this.newVideoButton.click();
  }
}
