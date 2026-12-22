import { describe, expect, it } from 'bun:test';
import { askTopic, closeLibrary, NEW_EDITOR, open, openLibrary, select, showAll } from '.';

const reading = open(NEW_EDITOR, 'script');

describe('the editor state', () => {
  it('opens a step with the focus, and closing it gives the focus up', () => {
    expect(reading).toMatchObject({ selected: 'script', takeFocus: true, library: null });
    expect(select(reading, null)).toMatchObject({ selected: null, takeFocus: false });
  });

  it('keeps the focus where it is when a step is selected by pointing', () => {
    expect(select(NEW_EDITOR, 'voice')).toMatchObject({ selected: 'voice', takeFocus: false });
  });

  it('shows the library or a panel, never both', () => {
    const adding = openLibrary(reading, null, null);
    expect(adding).toMatchObject({ selected: null, library: { arrow: null } });
    expect(select(adding, 'voice').library).toBeNull();
    expect(open(adding, 'voice').library).toBeNull();
    expect(closeLibrary(adding).library).toBeNull();
  });

  it('keeps the library open when the canvas clears its selection', () => {
    const adding = openLibrary(NEW_EDITOR, null, null);
    expect(select(adding, null).library).toEqual(adding.library);
  });

  it('asks for the topic on the topic step', () => {
    expect(askTopic(NEW_EDITOR, 'topic')).toMatchObject({
      selected: 'topic',
      takeFocus: true,
      isTopicMissing: true,
    });
  });

  it('counts every request to show the whole graph', () => {
    expect(showAll(showAll(NEW_EDITOR)).fitted).toBe(2);
  });
});
