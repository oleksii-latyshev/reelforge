import { RegistryContext } from '@effect/atom-react';
import { appRegistry } from '@/core/runtime';
import { App } from '../app.js';
import './styles.css';

export function Root() {
  return (
    <RegistryContext.Provider value={appRegistry}>
      <App />
    </RegistryContext.Provider>
  );
}
