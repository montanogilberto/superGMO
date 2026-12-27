import { setupIonicReact } from '@ionic/react';
import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { toastEnter } from './theme/toastEnter';
import './theme/variables.css';
import './theme/toast.css';

setupIonicReact({ mode: 'md', swipeBackEnabled: false, toastEnter });
createRoot(document.getElementById('root')!).render(<App />);
