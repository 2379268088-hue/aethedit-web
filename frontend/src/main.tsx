import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './styles/index.css';
import './styles/home.css';

const root = document.getElementById('root');

if (!root) {
  throw new Error('AethEdit: missing application root element #root.');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
