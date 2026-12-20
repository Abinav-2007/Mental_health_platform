import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(<App />);

// Ask the browser not to evict offline data under storage pressure (K07).
void navigator.storage?.persist?.();
