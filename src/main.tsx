import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme/themes.css';
import './theme/button-tokens.css';
import './styles/app.css';
import './styles/controls.css';
import { App } from './App';

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
