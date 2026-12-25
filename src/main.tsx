import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { Analytics } from '@vercel/analytics/react'
import { SpeedInsights } from '@vercel/speed-insights/react'
import './index.css'
import App from './App'
import { initSentry } from './lib/sentry'
import ErrorBoundary from './components/ErrorBoundary'
// nativeFetch MUST come before skewProtection so the URL rewrite
// happens first; skewProtection then sees the absolute production URL
// and stamps its header normally.
import './lib/nativeFetch'
import './lib/skewProtection'
import { installBodyScrollLock } from './lib/bodyScrollLock'
import { startUpdates } from './lib/appUpdate'
import { initNativeShell } from './lib/nativeBoot'
import { initNativeDeepLinks } from './lib/nativeDeepLinks'
import { initNativeBackButton } from './lib/nativeBackButton'
import { initNativePasskeys } from './lib/nativePasskeyShim'
import { initGlassRefraction } from './lib/glassRefraction'

/* Defer Sentry init to browser idle. The SDK is dynamic-imported
   inside initSentry() — without the deferral the chunk would still
   fetch eagerly via the main-thread parse path. ErrorBoundary
   buffers any errors that happen in the meantime and flushes once
   the SDK lands. requestIdleCallback is the right fit here (Safari
   < 17 needs the setTimeout fallback). */
if (typeof window !== 'undefined') {
  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => { initSentry(); }, { timeout: 3000 });
  } else {
    setTimeout(() => { initSentry(); }, 1500);
  }
}
// Watch the DOM for sheet / confirm-dialog / drawer overlays and
// lock body scroll while one is mounted. Single global observer —
// no per-sheet wiring, and any future sheet that follows the
// existing class conventions inherits the lock automatically.
installBodyScrollLock()

// Capacitor-only: hide the splash screen after first paint and align
// the status bar style to the current theme. No-op on web.
initNativeShell()

// Capacitor-only: route App Links / Universal Links (cardigan.mx/i/<t>,
// /c/<c>, ?billing=*, etc.) back into the in-app URL parser. No-op on web.
initNativeDeepLinks()

// Capacitor Android-only: own the hardware/gesture back button —
// dismiss the topmost overlay (shared Escape stack), then let the
// shell navigate home, then minimize the task. Without a listener,
// Capacitor's default finishes the activity from anywhere. Module-
// level so it also covers the logged-out AuthScreen. No-op on web + iOS.
initNativeBackButton()

// Capacitor iOS-only: install the WebAuthn shim so Supabase's passkey
// calls route to native ASAuthorization (Face ID / Touch ID) against the
// cardigan.mx passkey. No-op on web + Android. Fire-and-forget — it
// resolves well before the user could tap a passkey button.
initNativePasskeys()

// Chromium-only: true Liquid Glass refraction — SVG displacement
// filters routed into the chrome's backdrop-filter. No-op on WebKit
// (Safari / iOS), which keeps the CSS glass material.
initGlassRefraction()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
      {/* Vercel Analytics + Speed Insights — privacy-first by default
          (no cookies, no PII), so they don't trip the LFPDPPP banner.
          Both no-op outside Vercel's production hosting. */}
      <Analytics />
      <SpeedInsights />
    </ErrorBoundary>
  </StrictMode>,
)

// Latest version on every load, and quietly afterwards. No-op in the
// store apps, which update through the stores.
startUpdates()
