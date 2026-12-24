import { describe, expect, it } from 'bun:test';
import { parseTopicLines, queuedMessage, queueLabel } from '.';

describe('reading one topic per line', () => {
  it('trims the topics and ignores blank lines', () => {
    expect(parseTopicLines('  Tides \n\n   \nComets\n')).toEqual({
      topics: ['Tides', 'Comets'],
      problem: null,
    });
  });

  it('asks for a topic when every line is blank', () => {
    expect(parseTopicLines(' \n\n').problem).toBe('Enter at least one topic, one per line.');
  });

  it('takes 20 topics and refuses the 21st', () => {
    const lines = Array.from({ length: 21 }, (_, index) => `Topic ${index}`);
    expect(parseTopicLines(lines.slice(1).join('\n')).problem).toBeNull();
    expect(parseTopicLines(lines.join('\n')).problem).toBe(
      'A batch takes up to 20 topics. Remove 1 and try again.',
    );
  });

  it('names the too long line, counting the blank ones', () => {
    const text = ['Tides', '', 'Comets', 'a'.repeat(201)].join('\n');
    expect(parseTopicLines(text).problem).toBe('Line 4 is longer than 200 characters. Shorten it.');
    expect(parseTopicLines('a'.repeat(200)).problem).toBeNull();
  });

  it('counts characters as the API does', () => {
    expect(parseTopicLines('🐙'.repeat(200)).problem).toBeNull();
  });
});

describe('the words of a batch', () => {
  it('counts the videos on the button and in the status', () => {
    expect([0, 1, 3].map(queueLabel)).toEqual(['Queue videos', 'Queue 1 video', 'Queue 3 videos']);
    expect(queuedMessage(1)).toBe('1 video is queued.');
    expect(queuedMessage(3)).toBe('3 videos are queued. They run one after another.');
  });
});
