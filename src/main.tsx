import { createRoot } from 'react-dom/client';
import App from './App';
import { prefetchBakedRig } from './scene/bakedRig';
import './styles.css';

// Kick off parallel THB1 binary + PBR metal map prefetch before React hydration
prefetchBakedRig();

const root = document.getElementById('root');
if (root) {
  createRoot(root).render(<App />);
}
