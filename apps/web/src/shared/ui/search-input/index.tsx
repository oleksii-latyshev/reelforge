import { Input as BaseInput } from '@base-ui/react/input';

type Props = Omit<BaseInput.Props, 'className' | 'render' | 'type'>;

export function SearchInput(props: Props) {
  return (
    <BaseInput
      className="rounded-control border-separator focus-visible:border-action text-body box-border w-full border-2 px-3.5 py-3 font-sans text-inherit focus-visible:outline-none"
      type="search"
      {...props}
    />
  );
}
