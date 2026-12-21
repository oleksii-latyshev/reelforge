import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { type ApiFailure, isApiFailure } from '@/core/api';
import { savedErrorMessage } from '../../helpers/saved-error-message';
import { savedListAtom } from '../../model/atoms';
import type { RowActions } from '../../types';
import { SavedRow } from '../saved-row';

type Props = RowActions & { openId: string | null };

function failureText(cause: Cause.Cause<ApiFailure>): string {
  const error = Cause.squash(cause);
  return isApiFailure(error) ? savedErrorMessage(error) : 'The saved workflows could not be read.';
}

export function SavedRows({ openId, ...actions }: Props) {
  const list = useAtomValue(savedListAtom);
  return AsyncResult.match(list, {
    onInitial: () => null,
    onFailure: ({ cause }) => (
      <li role="alert" className="text-callout text-destructive px-3 py-2.5">
        {failureText(cause)}
      </li>
    ),
    onSuccess: ({ value }) =>
      value.map((saved) => (
        <SavedRow key={saved.id} saved={saved} isOpen={saved.id === openId} {...actions} />
      )),
  });
}
