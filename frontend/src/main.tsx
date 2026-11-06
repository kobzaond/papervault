import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import SharedCollectionView from './components/SharedCollectionView';
import { waitForBackend } from './api';
import './index.css';

const sharedToken = window.location.hash.match(/^#\/shared\/([a-f0-9]{32})$/)?.[1];

waitForBackend().finally(() => {
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      {sharedToken ? <SharedCollectionView token={sharedToken} /> : <App />}
    </React.StrictMode>
  );
});
