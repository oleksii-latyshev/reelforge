import { useAtomValue } from '@effect/atom-react';
import { Cause } from 'effect';
import { AsyncResult } from 'effect/reactivity';
import { type ApiFailure, apiErrorMessage, isApiFailure } from '@/core/api';
import { savedIdAtom } from '@/core/workflow-draft';
import { savedListAtom } from '../../model/atoms';
import { SavedRow } from '../saved-row';

type Props = { locked: boolean; onOpen: (savedId: string) => void };

function failureText(cause: Cause.Cause<ApiFailure>): string {
  const error = Cause.squash(cause);
  return isApiFailure(error) ? apiErrorMessage(error) : 'The saved workflows could not be read.';
}

export function SavedRows(actions: Props) {
  const openId = useAtomValue(savedIdAtom);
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
