import { RegistryContext } from '@effect/atom-react';
import { openJobAtom } from '@/core/current-job';
import { appRegistry } from '@/core/runtime';
import { App } from '../app.js';
import { readAddress } from './address';
import './styles.css';

const { job: addressedJob } = readAddress(window.location.search);
if (addressedJob) {
  appRegistry.mount(openJobAtom);
  appRegistry.set(openJobAtom, addressedJob);
}

export function Root() {
  return (
    <RegistryContext.Provider value={appRegistry}>
      <App />
    </RegistryContext.Provider>
  );
}
