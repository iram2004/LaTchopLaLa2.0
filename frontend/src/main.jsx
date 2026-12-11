// Styles d'abord : les feuilles propres a chaque interface (importees par les pages)
// doivent passer apres index.css et les tokens.
import './index.css';
import './shared/styles/tokens.css';
import './shared/styles/ui.css';
import React from 'react';
import ReactDOM from 'react-dom/client';
import { RouterProvider } from 'react-router-dom';
import { router } from './app/router.jsx';
import { Providers } from './app/providers.jsx';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Providers>
      <RouterProvider router={router} />
    </Providers>
  </React.StrictMode>,
);
