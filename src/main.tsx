import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { ClerkProvider } from '@clerk/react';
import { App } from './app/App';
import { ThemeProvider } from './lib/theme';
import { loadConfig } from './lib/config';
import { SetupNotice } from './app/SetupNotice';
import './index.css';

const { config, missing } = loadConfig();
const root = createRoot(document.getElementById('root') as HTMLElement);

if (missing.length > 0) {
  root.render(
    <StrictMode>
      <ThemeProvider>
        <SetupNotice missing={missing} />
      </ThemeProvider>
    </StrictMode>,
  );
} else {
  root.render(
    <StrictMode>
      <ThemeProvider>
        <ClerkProvider
          publishableKey={config.clerkPublishableKey}
          signInUrl="/sign-in"
          signUpUrl="/sign-up"
          afterSignOutUrl="/"
        >
          <BrowserRouter>
            <App config={config} />
          </BrowserRouter>
        </ClerkProvider>
      </ThemeProvider>
    </StrictMode>,
  );
}
