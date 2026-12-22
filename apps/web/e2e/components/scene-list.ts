import type { Page } from '@playwright/test';

export class SceneList {
  constructor(private readonly page: Page) {}

  get region() {
    return this.page.getByRole('region', { name: 'Scenes' });
  }

  get items() {
    return this.region.getByRole('listitem');
  }

  thumbnail(number: number) {
    return this.region.getByRole('img', { name: `Keyframe of scene ${number}` });
  }

  regenerateButton(number: number) {
    return this.region.getByRole('button', { name: `Regenerate scene ${number}`, exact: true });
  }

  prompt(number: number) {
    return this.region.getByRole('textbox', { name: `Image prompt for scene ${number}` });
  }

  async edit(number: number): Promise<void> {
    await this.regenerateButton(number).click();
  }

  async submit(): Promise<void> {
    await this.region.getByRole('button', { name: 'Regenerate scene', exact: true }).click();
  }

  async cancel(): Promise<void> {
    await this.region.getByRole('button', { name: 'Cancel' }).click();
  }
}
