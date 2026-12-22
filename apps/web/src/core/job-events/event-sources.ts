import { Context, Layer } from 'effect';

export type EventSourceHandle = {
  readonly readyState: number;
  readonly close: () => void;
  readonly addEventListener: (type: string, listener: (event: Event) => void) => void;
};

export class EventSources extends Context.Service<
  EventSources,
  { readonly open: (url: string) => EventSourceHandle }
>()('core/job-events/EventSources') {
  static readonly layer = Layer.succeed(EventSources, { open: (url) => new EventSource(url) });
}
