import type { Page } from '@playwright/test';
import { Canvas } from '../components/canvas';
import { JobActions } from '../components/job-actions';
import { LeaveDialog } from '../components/leave-dialog';
import { StepLibrary } from '../components/step-library';
import { StepPanel } from '../components/step-panel';
import { WorkflowsDialog } from '../components/workflows-dialog';

export class WorkflowPage {
  readonly actions: JobActions;
  readonly canvas: Canvas;
  readonly panel: StepPanel;
  readonly library: StepLibrary;
  readonly dialog: WorkflowsDialog;
  readonly leave: LeaveDialog;

  constructor(private readonly page: Page) {
    this.actions = new JobActions(page);
    this.canvas = new Canvas(page);
    this.panel = new StepPanel(page);
    this.library = new StepLibrary(page);
    this.dialog = new WorkflowsDialog(page);
    this.leave = new LeaveDialog(page);
  }

  get root() {
    return this.page.getByRole('region').filter({ has: this.page.getByRole('application') });
  }

  get name() {
    return this.page.getByRole('heading', { level: 2 }).first();
  }

  text(value: string | RegExp) {
    return this.page.getByText(value);
  }

  get runButton() {
    return this.page.getByRole('button', { name: /^Run( again)?$/ });
  }

  get discardButton() {
    return this.page.getByRole('button', { name: 'Discard changes' });
  }

  get saveButton() {
    return this.page.getByRole('button', { name: 'Save', exact: true });
  }

  async run(): Promise<void> {
    await this.runButton.click();
  }

  async discard(): Promise<void> {
    await this.discardButton.click();
  }

  async openWorkflows(): Promise<void> {
    await this.page.getByRole('button', { name: 'Workflows', exact: true }).click();
  }

  async setInstructions(step: string, text: string): Promise<void> {
    await this.canvas.select(step);
    await this.panel.textbox('Your instructions').fill(text);
  }
}
