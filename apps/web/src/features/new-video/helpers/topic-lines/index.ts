import { TOPIC_MAX_LENGTH } from '@/core/current-job';

const BATCH_MAX_TOPICS = 20;

export type TopicLines = {
  readonly topics: readonly string[];
  readonly problem: string | null;
};

export function parseTopicLines(text: string): TopicLines {
  const lines = text.split('\n').map((line) => line.trim());
  const topics = lines.filter((line) => line !== '');
  return { topics, problem: problemOf(lines, topics.length) };
}

export function queueLabel(count: number): string {
  if (count === 0) return 'Queue videos';
  return count === 1 ? 'Queue 1 video' : `Queue ${count} videos`;
}

export function queuedMessage(count: number): string {
  return count === 1
    ? '1 video is queued.'
    : `${count} videos are queued. They run one after another.`;
}

function problemOf(lines: readonly string[], count: number): string | null {
  if (count === 0) return 'Enter at least one topic, one per line.';
  if (count > BATCH_MAX_TOPICS) {
    return `A batch takes up to ${BATCH_MAX_TOPICS} topics. Remove ${count - BATCH_MAX_TOPICS} and try again.`;
  }
  const tooLong = lines.findIndex((line) => [...line].length > TOPIC_MAX_LENGTH);
  if (tooLong === -1) return null;
  return `Line ${tooLong + 1} is longer than ${TOPIC_MAX_LENGTH} characters. Shorten it.`;
}
