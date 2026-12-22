import { RegistryContext } from '@effect/atom-react';
import { openJobAtom } from '@/core/current-job';
import { appRegistry } from '@/core/runtime';
import { addressedAtom } from '@/core/workflow-draft';
import { readAddress } from './address';
import { Shell } from './shell';
import './styles.css';

const { job: addressedJob, workflow: addressedWorkflow } = readAddress(window.location.search);
appRegistry.set(addressedAtom, addressedWorkflow);
if (addressedJob) {
  appRegistry.mount(openJobAtom);
  appRegistry.set(openJobAtom, addressedJob);
}

export function Root() {
  return (
    <RegistryContext.Provider value={appRegistry}>
      <Shell />
    </RegistryContext.Provider>
  );
}
