import { Data } from 'effect';
import type { ApiFailure } from '@/core/api';
import type { ClipboardRefused } from '@/core/browser-files';

export class NoBuiltInWorkflow extends Data.TaggedError('NoBuiltInWorkflow') {}

export type DraftFailure = ApiFailure | NoBuiltInWorkflow | ClipboardRefused;
