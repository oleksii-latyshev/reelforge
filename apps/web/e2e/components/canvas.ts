import type { Locator, Page } from '@playwright/test';

export class Canvas {
  constructor(private readonly page: Page) {}

  get graph() {
    return this.page.getByRole('application');
  }

  step(title: string) {
    return this.graph.getByRole('group', { name: new RegExp(`^${title}(,|\\.|$)`) });
  }

  note(text: string) {
    return this.graph.getByRole('group', { name: `Note: ${text}` });
  }

  connection(from: string, to: string) {
    return this.graph.getByRole('img', { name: `Edge from ${from} to ${to}`, exact: true });
  }

  get addButton() {
    return this.graph.getByRole('button', { name: 'Add', exact: true });
  }

  get undoButton() {
    return this.graph.getByRole('button', { name: 'Undo' });
  }

  get redoButton() {
    return this.graph.getByRole('button', { name: 'Redo' });
  }

  get fullScreenButton() {
    return this.graph.getByRole('button', { name: 'Full screen', exact: true });
  }

  get exitFullScreenButton() {
    return this.graph.getByRole('button', { name: 'Exit full screen' });
  }

  get said() {
    return this.page.getByRole('status').filter({ hasText: /added\.|deleted\./ });
  }

  async select(title: string): Promise<void> {
    await this.step(title).click();
  }

  async add(): Promise<void> {
    await this.addButton.click();
  }

  async undo(): Promise<void> {
    await this.undoButton.click();
  }

  async redo(): Promise<void> {
    await this.redoButton.click();
  }

  async tidyUp(): Promise<void> {
    await this.graph.getByRole('button', { name: 'Tidy up' }).click();
  }

  async addBetween(from: string, to: string): Promise<void> {
    await this.graph.getByRole('button', { name: `Add a step between ${from} and ${to}` }).click();
  }

  async disconnect(from: string, to: string): Promise<void> {
    await this.graph
      .getByRole('button', { name: `Delete the connection between ${from} and ${to}` })
      .click();
  }

  async connect(from: string, to: string): Promise<void> {
    await this.#handle(this.step(from), 'right').dragTo(this.#handle(this.step(to), 'left'));
  }

  get zoomLevel() {
    return this.graph.getByText(/^\d+%$/);
  }

  async zoom(control: 'Zoom in' | 'Zoom out' | 'Fit'): Promise<void> {
    await this.graph.getByRole('button', { name: control, exact: true }).click();
  }

  get connectionButtons() {
    return this.graph.getByRole('button', { name: /connection between|step between/ });
  }

  async box(title: string) {
    const box = await this.step(title).boundingBox();
    if (!box) throw new Error(`The step ${title} is not on screen`);
    return box;
  }

  async offset(title: string, from: string) {
    const [step, anchor] = await Promise.all([this.box(title), this.box(from)]);
    return { x: Math.round(step.x - anchor.x), y: Math.round(step.y - anchor.y) };
  }

  async drag(title: string, by: { x: number; y: number }): Promise<void> {
    const { x, y, width, height } = await this.box(title);
    await this.page.mouse.move(x + width / 2, y + height / 2);
    await this.page.mouse.down();
    await this.page.mouse.move(x + width / 2 + by.x, y + height / 2 + by.y, { steps: 8 });
    await this.page.mouse.up();
  }

  async press(title: string, key: string, times = 1): Promise<void> {
    await this.step(title).focus();
    for (let count = 0; count < times; count += 1) await this.page.keyboard.press(key);
  }

  async top(title: string): Promise<number> {
    return (await this.box(title)).y;
  }

  #handle(step: Locator, side: 'left' | 'right') {
    return step.locator(`[data-handlepos="${side}"]`);
  }
}
