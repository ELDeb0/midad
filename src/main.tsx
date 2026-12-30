import {createRoot} from 'react-dom/client';
import {MidadErrorBoundary} from './components/common/MidadErrorBoundary';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <MidadErrorBoundary>
    <App />
  </MidadErrorBoundary>
);
