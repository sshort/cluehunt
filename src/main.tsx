import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { huntPictureUrls, registerOffline } from './shared/offline';
import { getDB, liveHunt } from './shared/store';
import './styles.css';

registerOffline(() => huntPictureUrls(liveHunt(getDB())));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
