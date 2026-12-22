import { Layer } from 'effect';
import { EventSources } from '..';

export const CLOSED = 2;
const CONNECTING = 0;

export class FakeEventSource extends EventTarget {
  readyState = 1;

  constructor(readonly url: string) {
    super();
  }

  close(): void {
    this.readyState = CLOSED;
  }

  emit(type: string, data: unknown): void {
    this.emitText(type, JSON.stringify(data));
  }

  emitText(type: string, data: string): void {
    this.dispatchEvent(new MessageEvent(type, { data }));
  }

  reconnect(): void {
    this.readyState = CONNECTING;
    this.dispatchEvent(new Event('error'));
  }

  giveUp(): void {
    this.readyState = CLOSED;
    this.dispatchEvent(new Event('error'));
  }
}

export function fakeSources() {
  const opened: FakeEventSource[] = [];
  const layer = Layer.succeed(EventSources, {
    open: (url) => {
      const source = new FakeEventSource(url);
      opened.push(source);
      return source;
    },
  });
  function latest(): FakeEventSource {
    const source = opened.at(-1);
    if (!source) throw new Error('No event source was opened');
    return source;
  }
  return { opened, latest, layer };
}
