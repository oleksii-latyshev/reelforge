import { Effect } from 'effect';
import { Atom } from 'effect/reactivity';
import { RECENT_JOBS } from '@/core/current-job';
import { RecentVideosService } from '../services/recent-videos-service';
import { runtime } from './runtime';

const REFRESH_EVERY = '5 seconds';

export const recentVideosAtom = runtime
  .atom(
    Effect.gen(function* () {
      const service = yield* RecentVideosService;
      return yield* service.list;
    }),
  )
  .pipe(
    Atom.setIdleTTL(0),
    Atom.runtime.withReactivity([RECENT_JOBS]),
    Atom.withRefresh(REFRESH_EVERY),
  );
