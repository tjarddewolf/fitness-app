import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { setGuestMode, storeToken } from './lib/auth'
import { registerServiceWorker } from './lib/pwa'
import { STATIC_MODE } from './lib/runtime'

if (STATIC_MODE) {
  // Remove hybrid-auth state left by earlier versions. The API also ignores it
  // in production, so a stale token can never trigger a backend request.
  storeToken(null)
  setGuestMode(true)
  registerServiceWorker()
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
