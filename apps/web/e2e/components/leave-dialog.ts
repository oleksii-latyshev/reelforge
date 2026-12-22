import type { Page } from '@playwright/test';

export class LeaveDialog {
  constructor(private readonly page: Page) {}

  get root() {
    return this.page.getByRole('dialog', { name: /first\?$/ });
  }

  async choose(answer: 'Save' | 'Do not save' | 'Cancel'): Promise<void> {
    await this.root.getByRole('button', { name: answer, exact: true }).click();
  }
}
