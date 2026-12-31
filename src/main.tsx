import * as React from 'react'
import * as ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from '@/context/AuthContext'
import { isBackendConfigured } from '@/lib/supabase'
import './index.css'

// Register the generated service worker (injectManifest, src/sw.ts).
// BASE_URL ensures the scope is correct for GitHub Pages project sites.
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    const swUrl = `${import.meta.env.BASE_URL}sw.js`
    navigator.serviceWorker.register(swUrl, { scope: import.meta.env.BASE_URL }).catch((error) => {
      console.warn('Service worker registration failed', error)
    })
  })
}

const basename = (import.meta.env.BASE_URL || '/loyalty/').replace(/\/$/, '') || '/'

function Root() {
  if (!isBackendConfigured) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background p-6">
        <div className="card-surface max-w-lg space-y-3 p-6">
          <h1 className="text-xl font-extrabold text-coffee-900">Backend not configured</h1>
          <p className="text-sm text-coffee-700">
            Copy <code className="rounded bg-coffee-100 px-1">.env.example</code> to{' '}
            <code className="rounded bg-coffee-100 px-1">.env</code> and set{' '}
            <code className="rounded bg-coffee-100 px-1">VITE_SUPABASE_URL</code> and{' '}
            <code className="rounded bg-coffee-100 px-1">VITE_SUPABASE_PUBLISHABLE_KEY</code>. Rebuild the app
            after saving.
          </p>
          <p className="text-xs text-muted-foreground">
            The publishable (anon) key is public client configuration. Never put the service role key in the
            frontend.
          </p>
        </div>
      </div>
    )
  }

  return (
    <React.StrictMode>
      <BrowserRouter basename={basename}>
        <AuthProvider>
          <App />
        </AuthProvider>
      </BrowserRouter>
    </React.StrictMode>
  )
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(<Root />)
