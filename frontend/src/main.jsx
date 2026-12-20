import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { AuthProvider } from './context/AuthContext.jsx';
import { PlatformAuthProvider } from './context/PlatformAuthContext.jsx';
import { SchoolProvider } from './context/SchoolContext.jsx';
import { BrandingProvider } from './context/BrandingContext.jsx';
import App from './App.jsx';
import './styles/theme.css';
import './styles/global.css';

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PlatformAuthProvider>
        <AuthProvider>
          <SchoolProvider>
            <BrandingProvider>
              <App />
            </BrandingProvider>
          </SchoolProvider>
        </AuthProvider>
      </PlatformAuthProvider>
    </BrowserRouter>
  </StrictMode>,
);
