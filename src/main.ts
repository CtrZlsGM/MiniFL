/**
 * @file src/main.ts
 * @role Vite entry point mounting the React MiniFL application shell.
 * @publicAPI (module entry point)
 */

import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import App from './app/App';
import './index.css';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(createElement(App));
}
