import { Layer } from 'effect';
import { Api } from '@/core/api';

export const CoreLive = Layer.mergeAll(Api.layer);
