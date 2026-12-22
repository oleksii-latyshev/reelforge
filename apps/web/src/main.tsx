import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Root } from './app/index.js';

const container = document.getElementById('root');
if (!container) {
  throw new Error('Missing #root element');
}

createRoot(container).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
