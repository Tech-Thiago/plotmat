import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'katex/dist/katex.min.css';
import './index.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ui/index.ts';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary scopeLabel="aplicação">
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
