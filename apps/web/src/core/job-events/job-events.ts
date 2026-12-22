import { Cause, Context, Data, Effect, Layer, Option, Queue, Schema, Stream } from 'effect';
import {
  ApiDecodeError,
  isFinal,
  JobStateSchema,
  type JobStatus,
  type Scene,
  SceneSchema,
  type Step,
  StepSchema,
} from '@/core/api';
import { type EventSourceHandle, EventSources } from './event-sources';

export type JobEvent =
  | { readonly type: 'step'; readonly step: Step }
  | { readonly type: 'scene'; readonly scene: Scene }
  | { readonly type: 'job'; readonly status: JobStatus; readonly video: string | null };

class JobStreamLost extends Data.TaggedError('JobStreamLost')<{
  readonly jobId: string;
}> {}

export type JobStreamFailure = JobStreamLost | ApiDecodeError;

type JobQueue = Queue.Queue<JobEvent, JobStreamFailure | Cause.Done>;

const CLOSED: typeof EventSource.CLOSED = 2;

function listen<A>(
  source: EventSourceHandle,
  queue: JobQueue,
  name: JobEvent['type'],
  schema: Schema.Decoder<A>,
  onData: (data: A) => void,
): void {
  const decode = Schema.decodeUnknownOption(Schema.fromJsonString(schema));
  source.addEventListener(name, (message) => {
    const data = 'data' in message ? message.data : undefined;
    const decoded = decode(data);
    if (Option.isSome(decoded)) return onData(decoded.value);
    source.close();
    Queue.failCauseUnsafe(queue, Cause.fail(new ApiDecodeError({ status: 200, cause: data })));
  });
}

function connect(source: EventSourceHandle, queue: JobQueue, jobId: string): EventSourceHandle {
  listen(source, queue, 'step', StepSchema, (step) => {
    Queue.offerUnsafe(queue, { type: 'step', step });
  });
  listen(source, queue, 'scene', SceneSchema, (scene) => {
    Queue.offerUnsafe(queue, { type: 'scene', scene });
  });
  listen(source, queue, 'job', JobStateSchema, ({ status, video }) => {
    Queue.offerUnsafe(queue, { type: 'job', status, video });
    if (!isFinal(status)) return;
    source.close();
    Queue.endUnsafe(queue);
  });
  source.addEventListener('error', () => {
    if (source.readyState !== CLOSED) return;
    Queue.failCauseUnsafe(queue, Cause.fail(new JobStreamLost({ jobId })));
  });
  return source;
}

export class JobEvents extends Context.Service<
  JobEvents,
  { readonly follow: (jobId: string) => Stream.Stream<JobEvent, JobStreamFailure> }
>()('core/job-events/JobEvents') {
  static readonly layer = Layer.effect(
    JobEvents,
    Effect.gen(function* () {
      const sources = yield* EventSources;
      return {
        follow: (jobId) =>
          Stream.callback<JobEvent, JobStreamFailure>((queue) =>
            Effect.acquireRelease(
              Effect.sync(() => {
                const url = `/api/jobs/${encodeURIComponent(jobId)}/events`;
                return connect(sources.open(url), queue, jobId);
              }),
              (source) => Effect.sync(() => source.close()),
            ),
          ),
      };
    }),
  );
}
