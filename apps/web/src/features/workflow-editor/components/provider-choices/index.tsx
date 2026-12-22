import type { Provider } from '@/core/workflow-draft';
import { Badge } from '@/shared/ui/badge';
import { CheckInput } from '@/shared/ui/check-input';

type Props = {
  name: string;
  providers: readonly Provider[];
  chosen: unknown;
  isLocked: boolean;
  onProvider: (id: string) => void;
};

export function ProviderChoices({ providers, ...choice }: Props) {
  const local = providers.filter((provider) => provider.local);
  const cloud = providers.filter((provider) => !provider.local);
  return (
    <>
      {local.length > 0 && <Choices title="This Mac" providers={local} {...choice} />}
      {cloud.length > 0 && <Choices title="Cloud" providers={cloud} {...choice} />}
    </>
  );
}

type ChoicesProps = Props & { title: string };

function Choices({ title, providers, name, chosen, isLocked, onProvider }: ChoicesProps) {
  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="text-footnote p-0 pb-2 font-semibold">{title}</legend>
      {providers.map((provider) => (
        <label
          key={provider.id}
          htmlFor={`provider-${name}-${provider.id}`}
          className="border-separator text-footnote grid-choice first-of-type:rounded-t-list has-focus-visible:outline-action/50 last:rounded-b-list grid min-h-14 cursor-pointer content-center items-center gap-x-2.5 gap-y-0.5 border px-3 py-2.5 not-last:border-b-0 has-focus-visible:outline-3 has-disabled:cursor-default"
        >
          <CheckInput
            type="radio"
            id={`provider-${name}-${provider.id}`}
            name={`provider-${name}`}
            checked={provider.id === chosen}
            disabled={isLocked || !provider.available}
            onChange={() => onProvider(provider.id)}
          />
          <span>{provider.title}</span>
          <ProviderBadge provider={provider} />
          {!provider.available && (
            <span className="text-caption text-secondary col-start-2 col-end-4 wrap-anywhere">
              Needs {provider.key}. Add it to .env and restart Reelforge.
            </span>
          )}
        </label>
      ))}
    </fieldset>
  );
}

function ProviderBadge({ provider }: { provider: Provider }) {
  if (provider.local) return <Badge tone="good">Local</Badge>;
  if (provider.live) return <Badge tone="info">Verified live</Badge>;
  return <Badge tone="neutral">Ready to connect</Badge>;
}
