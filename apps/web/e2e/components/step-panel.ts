import type { Page } from '@playwright/test';

export class StepPanel {
  constructor(private readonly page: Page) {}

  region(title: string) {
    return this.page.getByRole('region', { name: title, exact: true });
  }

  textbox(label: string) {
    return this.page.getByRole('textbox', { name: label, exact: true });
  }

  choice(label: string) {
    return this.page.getByRole('combobox', { name: label, exact: true });
  }

  provider(name: RegExp) {
    return this.page.getByRole('radio', { name });
  }

  style(name: string) {
    return this.page.getByRole('group', { name: 'Ready styles' }).getByRole('button', { name });
  }

  sendNotesBack() {
    return this.page.getByRole('checkbox', { name: /Send the notes back to/ });
  }

  get rerunButton() {
    return this.page.getByRole('button', { name: 'Run again from here' });
  }

  get deleteStepButton() {
    return this.page.getByRole('button', { name: 'Delete step' });
  }

  async close(): Promise<void> {
    await this.page.getByRole('button', { name: 'Close' }).click();
  }

  async deleteNote(): Promise<void> {
    await this.page.getByRole('button', { name: 'Delete note' }).click();
  }
}
