import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'novelaid-markdown/index.css';
import './plugins/settings';
import './styles/theme.css';
import './styles/app.css';
import App from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
