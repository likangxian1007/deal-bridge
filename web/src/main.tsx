import { createRoot } from 'react-dom/client';
import './themes.css';
import './styles.css';
import './platform.css';
import './lib/theme';
import { App } from './app/App';

createRoot(document.getElementById('root')!).render(<App />);
