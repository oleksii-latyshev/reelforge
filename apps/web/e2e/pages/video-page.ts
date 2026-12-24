import type { Page } from '@playwright/test';
import { JobActions } from '../components/job-actions';
import { SceneList } from '../components/scene-list';

export class VideoPage {
  readonly actions: JobActions;
  readonly scenes: SceneList;

  constructor(private readonly page: Page) {
    this.actions = new JobActions(page);
    this.scenes = new SceneList(page);
  }

  get topic() {
    return this.page.getByRole('textbox', { name: 'Topic' });
  }

  get generateButton() {
    return this.page.getByRole('button', { name: 'Generate video' });
  }

  get videos() {
    return this.page.getByRole('region', { name: 'Videos' });
  }

  video(topic: string) {
    return this.videos.getByRole('button', { name: topic });
  }

  mode(name: 'One topic' | 'Several topics') {
    return this.page.getByRole('button', { name, exact: true });
  }

  get topics() {
    return this.page.getByRole('textbox', { name: 'Topics' });
  }

  get queueButton() {
    return this.page.getByRole('button', { name: /^Queu/ });
  }

  get queuedStatus() {
    return this.page.getByRole('status').filter({ hasText: /queued/ });
  }

  async queue(lines: string): Promise<void> {
    await this.mode('Several topics').click();
    await this.topics.fill(lines);
    await this.queueButton.click();
  }

  get progress() {
    return this.page.getByRole('region', { name: 'Progress' });
  }

  get status() {
    return this.progress.getByRole('status');
  }

  step(title: string) {
    return this.progress.getByRole('listitem').filter({
      has: this.page.getByRole('progressbar', { name: title, exact: true }),
    });
  }

  bar(title: string) {
    return this.progress.getByRole('progressbar', { name: title, exact: true });
  }

  get result() {
    return this.page.getByRole('region', { name: 'Your video' });
  }

  get downloadLink() {
    return this.result.getByRole('link', { name: 'Download MP4' });
  }

  async generate(topic: string): Promise<void> {
    await this.topic.fill(topic);
    await this.generateButton.click();
  }

  async download() {
    const download = this.page.waitForEvent('download');
    await this.downloadLink.click();
    return download;
  }
}
