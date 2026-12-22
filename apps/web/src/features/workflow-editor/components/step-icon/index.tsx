import { lookOf } from '../../helpers/step-look';
import { stepIcon } from './styles';

type Props = { type: string };

export function StepIcon({ type }: Props) {
  const { tone, icon } = lookOf(type);
  return (
    <span className={stepIcon({ tone })}>
      <svg
        className="size-3.5"
        viewBox="0 0 16 16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={icon} />
      </svg>
    </span>
  );
}
