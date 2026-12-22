import type { Page } from '@playwright/test';

export class WorkflowsDialog {
  constructor(private readonly page: Page) {}

  get root() {
    return this.page.getByRole('dialog', { name: 'Workflows' });
  }

  get name() {
    return this.root.getByRole('textbox', { name: /^Save/ });
  }

  get said() {
    return this.root.getByRole('status');
  }

  get alert() {
    return this.root.getByRole('alert');
  }

  openButton(name: string) {
    return this.root.getByRole('button', { name: `Open ${name}`, exact: true });
  }

  row(name: string) {
    return this.root.getByRole('listitem').filter({ hasText: name });
  }

  get importButton() {
    return this.root.getByRole('button', { name: 'Import a file' });
  }

  async saveAs(name: string): Promise<void> {
    await this.name.fill(name);
    await this.root.getByRole('button', { name: 'Save', exact: true }).click();
  }

  async openWorkflow(name: string): Promise<void> {
    await this.openButton(name).click();
  }

  async rename(name: string, next: string): Promise<void> {
    await this.root.getByRole('button', { name: `Rename ${name}`, exact: true }).click();
    await this.root.getByRole('textbox', { name: `New name for ${name}` }).fill(next);
    await this.root.getByRole('button', { name: 'Rename', exact: true }).click();
  }

  async duplicate(name: string): Promise<void> {
    await this.root.getByRole('button', { name: `Duplicate ${name}`, exact: true }).click();
  }

  async askToDelete(name: string): Promise<void> {
    await this.root.getByRole('button', { name: `Delete ${name}`, exact: true }).click();
  }

  async confirm(answer: 'Delete' | 'Keep'): Promise<void> {
    await this.root.getByRole('button', { name: answer, exact: true }).click();
  }

  async exportFile() {
    const download = this.page.waitForEvent('download');
    await this.root.getByRole('button', { name: 'Export a file' }).click();
    return download;
  }

  async copyJson(): Promise<void> {
    await this.root.getByRole('button', { name: 'Copy as JSON' }).click();
  }

  async importFile(name: string, content: string): Promise<void> {
    const chooser = this.page.waitForEvent('filechooser');
    await this.importButton.click();
    await (await chooser).setFiles({
      name,
      mimeType: 'application/json',
      buffer: Buffer.from(content),
    });
  }

  async close(): Promise<void> {
    await this.root.getByRole('button', { name: 'Close' }).click();
  }
}
