import { Layer } from 'effect';
import { Api } from '@/core/api';
import { EventSources, JobEvents } from '@/core/job-events';

export const CoreLive = Layer.mergeAll(
  Api.layer,
  JobEvents.layer.pipe(Layer.provide(EventSources.layer)),
);
