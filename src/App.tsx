import React, { useEffect, useState, useRef, lazy, Suspense } from "react";
import { useAuth } from "./hooks/useAuth";
import { useToastQueue } from "./hooks/useToastQueue";
import { useEngagementPrompts } from "./hooks/useEngagementPrompts";
import { useLaunchParams } from "./hooks/useLaunchParams";
import { useCardiganContextValue } from "./hooks/useCardiganContextValue";
import ErrorBoundary from "./components/ErrorBoundary";
import { LoadingSkeleton, SkeletonCrossfade } from "./components/LoadingSkeleton";
import { isNative } from "./lib/platform";
import { useNoteCrypto } from "./hooks/useNoteCrypto";
import { useActionSheets } from "./hooks/useActionSheets";
import { useProGatedNav } from "./hooks/useProGatedNav";
import { useViewedAccount } from "./hooks/useViewedAccount";
import { ViewedAccountPanel } from "./screens/settings/ViewedAccountPanel";
import { useUndoableDelete } from "./hooks/useUndoableDelete";
import { useGroupsEnabled } from "./hooks/useGroupsEnabled";
import { useForegroundToasts } from "./hooks/useForegroundToasts";
import { AppOverlays } from "./components/app/AppOverlays";
import { AppBanners } from "./components/app/AppBanners";
import { AppTopbar } from "./components/app/AppTopbar";
import { AppSheets } from "./components/app/AppSheets";
import { useAvatarUrl } from "./hooks/useAvatarUrl";
import { useCardiganData, isAdmin } from "./hooks/useCardiganData";
import type { CardiganData } from "./hooks/useCardiganData";
import { useDemoData } from "./hooks/useDemoData";
import { useNavigation } from "./hooks/useNavigation";
import { CardiganProvider } from "./context/CardiganContext";
import { I18nProvider, useT } from "./i18n/index";
// Importer factories are extracted so we can both lazy-load AND
// prefetch the chunks. The prefetch path (called from useEffect +
// hamburger hover/focus, see AppShell) imports the module so the
// browser caches it; the lazy wrapper then resolves instantly when
// the user actually opens the surface. Without the prefetch the
// first hamburger tap on a cold load gets a "nothing happens" beat
// while the chunk fetches in the background — Suspense fallback={null}.
// The matching lazy() component declarations live where they render —
// Drawer here, the payment/expense/command-palette ones in AppSheets —
// and resolve the same Vite chunk these factories warm.
const drawerImport = () => import("./components/Drawer");
const paymentModalImport = () => import("./components/PaymentModal");
const expenseSheetImport = () => import("./components/sheets/ExpenseSheet");
const commandPaletteImport = () => import("./components/CommandPalette");
const Drawer = lazy(() => drawerImport().then(m => ({ default: m.Drawer })));
import { useKeyboardShortcuts } from "./hooks/useKeyboardShortcuts";
import { useEscape } from "./hooks/useEscape";
import { useViewport } from "./hooks/useViewport";
import { useEdgeSwipeGesture } from "./hooks/useEdgeSwipeGesture";
import { PullToRefresh } from "./components/PullToRefresh";
import { OfflineBanner } from "./components/OfflineBanner";
import { InstallPrompt } from "./components/InstallPrompt";
import { useConnectivity } from "./hooks/useConnectivity";
import { AuthSplash } from "./components/AuthSplash";
import { useTutorial } from "./hooks/useTutorial";
import { ToastStack } from "./components/Toast";
import { Home } from "./screens/Home";
/* Secondary screens — lazy-loaded so the main bundle drops the
   weight of components a user may never visit in a session.
   Patients pulls in PatientExpediente + the full edit sheet;
   Agenda has Day/Week/Month + drag-drop; Finances has charts,
   PagosTab, Balances; Settings is huge (subscription, encryption,
   calendar token, accent picker). LoadingSkeleton is the Suspense
   fallback (already keyed by screen name for per-screen shapes). */
const Agenda = lazy(() => import("./screens/Agenda").then(m => ({ default: m.Agenda })));
const Patients = lazy(() => import("./screens/Patients").then(m => ({ default: m.Patients })));
const Groups = lazy(() => import("./screens/Groups").then(m => ({ default: m.Groups })));
const Finances = lazy(() => import("./screens/Finances").then(m => ({ default: m.Finances })));
const Archivo = lazy(() => import("./screens/Archivo").then(m => ({ default: m.Archivo })));
const Settings = lazy(() => import("./screens/Settings").then(m => ({ default: m.Settings })));
const PrivacyPolicy = lazy(() => import("./screens/PrivacyPolicy").then(m => ({ default: m.PrivacyPolicy })));
// Patient surface — entire subtree never runs for therapist accounts
// (and vice versa). Lazy so the dominant therapist cold-start doesn't
// pull in the patient portal it'll never render.
const PatientClaimScreen = lazy(() => import("./screens/patient/PatientClaimScreen").then(m => ({ default: m.PatientClaimScreen })));
const PatientClaimGate = lazy(() => import("./screens/patient/PatientClaimGate").then(m => ({ default: m.PatientClaimGate })));
const PatientApp = lazy(() => import("./screens/patient/PatientApp").then(m => ({ default: m.PatientApp })));
// AuthScreen is only mounted pre-login; after first login the import
// stays in the cache and contributes nothing further. Keeping it lazy
// shaves the unauth shell down as well.
const AuthScreen = lazy(() => import("./screens/AuthScreen").then(m => ({ default: m.AuthScreen })));
import { useRoleDetection } from "./hooks/useRoleDetection";
import { setInviteToken, getInviteToken } from "./utils/inviteTokenStorage";
// Admin dashboard is gated by isAdmin(user) and lives on its own
// `#admin/...` route family. Lazy so the chunk only ships when the
// admin (one user platform-wide) actually opens it.
const AdminLayout = lazy(() => import("./screens/admin/AdminLayout").then(m => ({ default: m.AdminLayout })));
// One-time onboarding steps — never re-visited by an established
// account, so lazy with no perceptible Suspense cost (the screens
// are simple and the gating logic above keeps them off the cold
// path for everyone except the user signing up right now).
const ProfessionOnboarding = lazy(() => import("./screens/ProfessionOnboarding").then(m => ({ default: m.ProfessionOnboarding })));
const SignupSourceStep = lazy(() => import("./screens/SignupSourceStep").then(m => ({ default: m.SignupSourceStep })));
import { useUserProfile } from "./hooks/useUserProfile";
import { useAccentTheme } from "./hooks/useAccentTheme";
import { useFontScale } from "./hooks/useFontScale";
import { DEFAULT_PROFESSION, SIGNUP_SOURCE_CUTOFF_ISO } from "./data/constants";
import { setSentryProfession } from "./lib/sentry";
import { identify as analyticsIdentify, reset as analyticsReset } from "./lib/analytics";
import MfaChallengeGate from "./components/MfaChallengeGate";
import { PasswordRecoveryScreen } from "./components/PasswordRecoveryScreen";
import { UpdatePrompt } from "./components/UpdatePrompt";
import { useTheme } from "./hooks/useTheme";
import { useNotifications } from "./hooks/useNotifications";
import { useSubscription } from "./hooks/useSubscription";
import "./utils/logBuffer";
import "./styles/index.css";

// Boundary alias for untyped domain/hook/context data flowing in from
// the still-JS data layer. See the migration conventions — mechanical,
// behavior-preserving; not a real domain model.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

// The trial-reminder cadence is intentionally light — a few nudges across
// the 30-day window respects the user's attention more than a daily
// final-week barrage, and each modal is suppressed if the user opened the
// plan sheet within the last 3 days. The cadence constants + the
// eligibility decisions live in utils/modalGates (pure + unit-tested);
// the side-effect orchestration (localStorage read/write, setTimeout,
// setState) lives in hooks/useEngagementPrompts.

// AuthSplash is the single brand-loading surface for the entire boot
// sequence (Suspense fallbacks, auth/role gates, and the MFA gate). It
// lives in its own module so MfaChallengeGate can render the exact same
// splash instead of a bare "Cargando" line — see components/AuthSplash.

// Passkey enrollment-nudge cadence (respectful but persistent) lives in
// utils/modalGates (PASSKEY_PROMPT_MAX_ASKS / _COOLDOWN_MS + the
// shouldPromptPasskey decision); the nudge effect itself is in
// hooks/useEngagementPrompts.

function CardiganApp() {
  const { user, loading: authLoading, signUp, signIn, signInWithMagicLink, signInWithPasskey, signInWithProvider, signOut, refreshUser, recoveryMode, inviteMode, setNewPassword } = useAuth();
  const [demoMode, setDemoMode] = useState(false);
  // When set, AuthScreen mounts directly into the signup sheet — used by the
  // demo banner's "Crear cuenta" button AND by the ?ref=<code> referral-link
  // capture below, so a visitor arriving from a friend's invite link skips
  // the landing page entirely.
  const [authIntent, setAuthIntent] = useState<string | null>(() => {
    // Capture acquisition signals at initial render so they're in
    // place BEFORE the auth gate. Two channels:
    //   ?ref=<code>          — peer referral code (existing user invites
    //                          a friend). Existed before influencer codes.
    //   /c/<CODE>            — influencer / partner discount code. Parsed
    //                          from pathname directly because Vercel
    //                          rewrites preserve the SOURCE URL in the
    //                          browser (window.location.search stays
    //                          empty for the rewritten dest); the only
    //                          way client-side JS sees the code is to
    //                          read pathname. Also accepts ?ic=<code>
    //                          as a manual fallback for testing.
    // Both are stashed in sessionStorage so they survive the email-
    // verify roundtrip and useSubscription.startCheckout can pull them
    // when the user actually subscribes. URL is then cleaned via
    // replaceState so a refresh / screenshot doesn't leak.
    if (typeof window === "undefined") return null;
    try {
      const params = new URLSearchParams(window.location.search);
      let captured = false;
      let pathRewrite = null;

      const ref = params.get("ref");
      if (ref) {
        const sanitized = ref.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
        if (sanitized) {
          try { sessionStorage.setItem("cardigan.referralFromUrl", sanitized); }
          catch { /* private mode — fine, URL gets stripped anyway */ }
          captured = true;
        }
        params.delete("ref");
      }

      // Influencer code via /c/CODE pathname OR ?ic=CODE query.
      // Accept both for robustness (deep-links shared as the canonical
      // /c/ path; manual debugging via ?ic= still works).
      const matchPath = window.location.pathname.match(/^\/c\/([A-Za-z0-9]+)\/?$/);
      const rawIc = matchPath ? matchPath[1] : params.get("ic");
      if (rawIc) {
        const sanitized = rawIc.trim().toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
        // Min length matches the influencer_codes.code check constraint
        // (4-20 chars). A 3-char prefix that incidentally matches /c/
        // shouldn't try to apply.
        if (sanitized && sanitized.length >= 4) {
          try { sessionStorage.setItem("cardigan.influencerCodeFromUrl", sanitized); }
          catch { /* ignore */ }
          captured = true;
        }
        if (matchPath) pathRewrite = "/";
        params.delete("ic");
      }

      // Patient invite link via /i/<token> pathname. Vercel rewrites
      // /i/:token → /index.html (vercel.json), preserving the source
      // URL. Pull the token out, stash it (localStorage, not session
      // — see inviteTokenStorage.js for why: the email-verification
      // round-trip opens a NEW tab, and sessionStorage is per-tab),
      // and route the URL back to / so a refresh / screenshot doesn't
      // leak the credential.
      // Unlike the other capture paths, an invite link does NOT seed
      // authIntent — the patient should land on the claim screen
      // (with the therapist's name + a friendly intro) BEFORE
      // choosing signup vs. sign-in. Pre-seeding authIntent="signup"
      // would short-circuit the claim screen and drop them straight
      // on AuthScreen, which is exactly what the prior "click the
      // link → land on the marketing page" bug looked like.
      let inviteCaptured = false;
      const inviteMatch = window.location.pathname.match(/^\/i\/([A-Za-z0-9_-]+)\/?$/);
      if (inviteMatch) {
        const inviteToken = inviteMatch[1];
        if (inviteToken) {
          setInviteToken(inviteToken);
          inviteCaptured = true;
          captured = true;
          pathRewrite = "/";
        }
      }

      if (!captured) return null;
      const newUrl = (pathRewrite || window.location.pathname)
        + (params.toString() ? `?${params.toString()}` : "")
        + window.location.hash;
      window.history.replaceState({}, "", newUrl);
      // Auto-jump to signup ONLY for the marketing-funnel captures
      // (referral / influencer code). For invite captures, return
      // null so the claim screen renders first.
      return inviteCaptured ? null : "signup";
    } catch { return null; }
  });
  // MFA gate state — `mfaResolved` flips true once MfaChallengeGate
  // determines no challenge is needed OR a challenge succeeds. Reset
  // whenever the user changes (sign-out / sign-in) so we re-check.
  const [mfaResolved, setMfaResolved] = useState(false);
  // Bumps every time a patient-invite claim succeeds. Forces the
  // role-detection hook to re-fire so the freshly-linked patient
  // gets routed into PatientApp without a manual reload.
  const [roleVersion, setRoleVersion] = useState(0);
  // Tracks whether a patient-invite token is in storage. Re-read on
  // every render — localStorage access is a synchronous global, so
  // this is effectively free, and PatientClaimGate clears it after
  // success / failure. getInviteToken() also evicts entries past
  // the 30-day TTL on the way out.
  const inviteToken = getInviteToken();
  const role = useRoleDetection(user, roleVersion);
  const theme = useTheme();
  // Reset the gate when the user identity changes (sign-out → sign-in,
  // or a different account). Synchronous setState in this effect is
  // intentional — we MUST gate the next render before any of AppShell's
  // data fetches kick off. Same pattern as useUserProfile's userId reset.
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { setMfaResolved(false); }, [user?.id]);

  // "Ver ejemplo" bridge — a signed-in user with an empty account can
  // peek at the populated demo dataset without touching their own data
  // (Home's zero-patient welcome dispatches this event; same pattern as
  // the SW's cardigan-update-ready). Their session persists; exiting
  // the demo drops them back into their real, still-empty account.
  useEffect(() => {
    const onEnterDemo = () => setDemoMode(true);
    window.addEventListener("cardigan-enter-demo", onEnterDemo);
    return () => window.removeEventListener("cardigan-enter-demo", onEnterDemo);
  }, []);

  if (authLoading && !demoMode) {
    return <AuthSplash />;
  }

  if (demoMode) {
    // Patient-portal demo escape hatch: vite --mode e2e + ?demoRole=patient
    // routes into the patient surface with fixture data instead of the
    // therapist AppShell. Used by the e2e patient-portal smoke test.
    // Production demo users (no MODE=e2e) never hit this branch —
    // import.meta.env.MODE is statically replaced by Vite at build time
    // so the predicate folds to false outside the test build.
    const demoPatientRole = import.meta.env.MODE === "e2e"
      && typeof window !== "undefined"
      && new URLSearchParams(window.location.search).get("demoRole") === "patient";
    if (demoPatientRole) {
      const fakeUser = { id: "demo-patient-user", email: "demo@cardigan.mx", user_metadata: {} };
      return (
        <Suspense fallback={<AuthSplash />}>
          <PatientApp user={fakeUser} signOut={() => setDemoMode(false)} demo />
        </Suspense>
      );
    }
    // Anonymous visitors exit the demo into the signup sheet; a
    // signed-in user exploring via "Ver ejemplo" exits back into their
    // own account (session persisted underneath the demo shell).
    return (
      <AppShell
        user={null}
        signOut={() => { if (!user) setAuthIntent("signup"); setDemoMode(false); }}
        demo
        demoHasAccount={!!user}
        theme={theme}
      />
    );
  }

  // Password recovery takes priority over every other gate. Supabase
  // auto-signs the user in via the recovery token, so `user` is set —
  // but they need to set a new password before doing anything else.
  // setNewPassword signs them out on success, dropping them into
  // AuthScreen with the freshly-set credential.
  // Recovery + invite both gate the user behind a "set your password"
  // screen before letting them into AppShell. Same component, mode
  // switches the title/body copy.
  if (recoveryMode || inviteMode) {
    return <PasswordRecoveryScreen
      onSubmit={setNewPassword}
      onSignOut={signOut}
      mode={inviteMode ? "invite" : "recovery"}
    />;
  }

  if (!user) {
    // Patient-invite landing — unauthenticated user clicked the
    // /i/<token> URL. Show the welcome card with the therapist's
    // name + profession and route to AuthScreen on CTA tap. The
    // token persists in sessionStorage through the auth round-trip
    // so PatientClaimGate can fire the claim once they're signed in.
    //
    // The !authIntent guard matters: tapping "Crear cuenta" /
    // "Ya tengo cuenta" calls setAuthIntent(...) to advance to
    // AuthScreen below. Without the guard, we'd stay parked on
    // PatientClaimScreen forever (the inviteToken remains in
    // sessionStorage by design — it's needed for the post-auth
    // claim) and the buttons would appear to do nothing.
    // PatientClaimScreen + AuthScreen are lazy — wrap in Suspense
    // so the lazy fetch doesn't unmount the unauth shell. Fallback
    // is the same splash the role-loading gate below renders, so
    // the user sees uninterrupted brand chrome while the chunk loads.
    if (inviteToken && !authIntent) {
      return (
        <Suspense fallback={<AuthSplash />}>
          <PatientClaimScreen
            token={inviteToken}
            onCreateAccount={() => setAuthIntent("signup")}
            onSignIn={() => setAuthIntent("login")}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<AuthSplash />}>
        <AuthScreen onSignIn={signIn as Row} onSignUp={signUp as Row} onProvider={signInWithProvider as Row} onMagicLink={signInWithMagicLink as Row} onPasskey={signInWithPasskey} onDemo={() => { setAuthIntent(null); setDemoMode(true); }} autoOpen={authIntent ?? undefined} />
      </Suspense>
    );
  }

  // Block the main shell behind the MFA gate. Self-resolves to no-op
  // when the user has no MFA factor enrolled — see MfaChallengeGate.
  if (!mfaResolved) {
    return <MfaChallengeGate onResolved={() => setMfaResolved(true)} onSignOut={signOut} />;
  }

  // Authenticated user just came back from clicking an invite link.
  // Fire the claim, show a brief "Vinculando…" spinner, then bump
  // the role version so role-detection re-runs and routes them
  // into PatientApp.
  if (inviteToken) {
    return (
      <Suspense fallback={<AuthSplash />}>
        <PatientClaimGate
          token={inviteToken}
          user={user}
          onComplete={() => setRoleVersion(v => v + 1)}
          onSignOut={signOut}
        />
      </Suspense>
    );
  }

  // Role detection: which shell does this user belong in? Loading
  // state is brief (one parallel pair of queries); reusing the
  // splash visual the auth gate above also uses.
  if (role.role === "loading") {
    return <AuthSplash />;
  }

  // Patient shell — completely separate surface from the therapist
  // app. Mounts its own data hook, its own (minimal) context.
  if (role.role === "patient") {
    return (
      <Suspense fallback={<AuthSplash />}>
        <PatientApp user={user} signOut={signOut} />
      </Suspense>
    );
  }

  // Orphan — signed in but no profession + no linked patient row.
  // Brand-new account where profession-onboarding hasn't completed
  // yet falls through to the existing AppShell flow which surfaces
  // the onboarding sheet. (The therapist app handles its own
  // first-run profession picker.) For genuine orphans (deleted
  // therapist account, etc) the AppShell shows the existing empty
  // state. Future iteration could surface a "you've been signed
  // out by your therapist" message; v1 reuses what's there.
  return <AppShell user={user} signOut={signOut} refreshUser={refreshUser} theme={theme} />;
}

export default function Cardigan() {
  return (
    <I18nProvider>
      <CardiganApp />
      {/* Mount UpdatePrompt outside CardiganApp so the "Actualización
          disponible" toast shows even on the auth screen / demo mode. */}
      <UpdatePrompt />
    </I18nProvider>
  );
}

type AppShellProps = {
  user: Row;
  signOut: Row;
  refreshUser?: Row;
  demo?: boolean;
  /* True when a signed-in user is exploring the demo via "Ver ejemplo"
     — flips the demo banner CTA from "Crear cuenta" to "Salir". */
  demoHasAccount?: boolean;
  theme?: Row;
};

function AppShell({ user, signOut, refreshUser, demo, demoHasAccount, theme }: AppShellProps) {
  const { t, setProfession: setI18nProfession } = useT();
  const { screen, direction, navigate, pushLayer, popLayer, removeLayer } = useNavigation();
  const setScreen = navigate; // alias for compatibility
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Idle-prefetch the lazy interactive chunks once the shell renders.
  // requestIdleCallback (Chromium/FF) runs after first paint when the
  // main thread is idle; Safari falls back to a 1.5s setTimeout. By
  // the time a therapist taps the hamburger / FAB / command palette
  // these chunks are warm in the browser cache and Suspense resolves
  // instantly — the "fallback={null}" beat we'd otherwise see on cold
  // load disappears.
  useEffect(() => {
    const prefetch = () => {
      drawerImport(); commandPaletteImport();
      paymentModalImport(); expenseSheetImport();
    };
    const ric = typeof window !== "undefined" && window.requestIdleCallback;
    if (ric) {
      const id = ric(prefetch, { timeout: 3000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const id = setTimeout(prefetch, 1500);
    return () => clearTimeout(id);
  }, []);
  const { isTablet } = useViewport();
  const [viewAsUserId, setViewAsUserId] = useState<string | null>(null);
  // Whose name, email and greeting the app shows. `user` stays the
  // signed-in account and is what every write / session call must use;
  // `shownUser` is display only.
  const viewed = useViewedAccount(viewAsUserId);
  const shownUser = viewed.user || user;
  // Where the admin came from when they entered "view as user" mode.
  // Captured as the full hash so the exit path can drop them BACK on
  // the exact admin page (Usuarios, the user's detail tab, etc.) they
  // launched from — instead of the previous behavior that always
  // dumped them on Home regardless of origin.
  const viewAsOriginHashRef = useRef<string | null>(null);
  // `localHideFab` is controlled by non-tutorial callers (e.g. the Patients
  // expediente drawer). The tutorial contributes its own reason to hide
  // the FAB, derived synchronously from `tutorial` state below — that way
  // when the tutorial ends there's no single-frame lag where the tutorial
  // overlay is gone but BottomTabs haven't mounted back yet (which used
  // to show as dark bands on the safe areas in dark mode).
  const [localHideFab, setHideFab] = useState(false);
  // Lets a screen hide the bottom-tab pill (e.g. Agenda bulk-select mode,
  // which puts its own action bar at the bottom). Reset by the screen on exit.
  const [localHideBottomTabs, setHideBottomTabs] = useState(false);
  // Groups feature toggle (Settings → Funciones) — per-user, localStorage-
  // persisted, default ON. Extracted to useGroupsEnabled.
  const { groupsEnabled, setGroupsEnabled } = useGroupsEnabled(viewAsUserId || user?.id);
  const [bugReportOpen, setBugReportOpen] = useState(false);
  // Activation-complete share sheet — opens when ActivationChecklist
  // crosses 0→all-done. Reuses the user's referral code so the user
  // can share with a colleague at the moment they feel best about
  // having finished setup.
  const [activationShareOpen, setActivationShareOpen] = useState(false);
  // The encryption unlock prompt is dismissable for the current
  // session — closing the tab re-prompts on next visit. Until then,
  // encrypted notes still render as "[cifrado]" since noteCrypto.canEncrypt
  // stays false.
  const [cryptoGateDismissed, setCryptoGateDismissed] = useState(false);
  const admin = !demo && isAdmin(user);

  // Note encryption — opt-in, per-user. The hook self-fetches status
  // on mount and exposes encrypt/decrypt callbacks that the data layer
  // threads through to useNotes + the notes fetch path.
  // Skip in demo mode (no real account) and in admin "view as user"
  // mode (writes are blocked there anyway).
  const noteCrypto = useNoteCrypto({ user: (demo || viewAsUserId) ? null : user });
  // Multi-profession: fetch the active user's profession row. In demo
  // mode this short-circuits to null. In admin "view as user" mode the
  // target user's profession is fetched (RLS allows it via the admin
  // policy) so the labels match what that user actually sees.
  const profileUserId = demo ? null : (viewAsUserId || user?.id || null);
  const userProfile = useUserProfile(profileUserId);
  // Demo mode lets the visitor preview each profession's flavor — the
  // picker lives in the demo banner. Live mode (real user) ignores this
  // and uses the loaded user_profiles row instead.
  const [demoProfession, setDemoProfession] = useState<string>(DEFAULT_PROFESSION);
  const profession = demo
    ? demoProfession
    : (userProfile.profession || DEFAULT_PROFESSION);
  // Push the active profession into the I18nProvider so future
  // {client.s}/{session.p}/etc. placeholders in t() resolve to this
  // profession's vocabulary. Demo and view-as flows both update too.
  useEffect(() => {
    setI18nProfession(profession);
  }, [profession, setI18nProfession]);
  // Accent palette is a per-user preference (Settings → Apariencia),
  // independent of profession — every user defaults to the base teal
  // and can opt into one of the alternate accents from the picker.
  // useAccentTheme hydrates the `data-accent` attribute on <html>;
  // accent-themes.css remaps `--teal*` / `--accent*` via the cascade.
  const accentTheme = useAccentTheme();
  // User text-size preference — hydrates `data-font-scale` on <html>;
  // base.css maps it to the --text-scale-user multiplier. This is the
  // accessibility path for larger text (OS text scaling is disabled
  // via text-size-adjust: none for WKWebView consistency).
  const fontScale = useFontScale();
  // Tag Sentry events with the active profession + demo flag so
  // profession-specific bugs are easy to triage in the Sentry UI.
  useEffect(() => {
    setSentryProfession(profession, { demo: !!demo });
  }, [profession, demo]);

  // Analytics identify / reset (Vercel Analytics — see src/lib/analytics.js).
  // Demo and admin-view-as both bypass — demo isn't a real user, and
  // view-as is the admin masquerading (we'd pollute the target
  // user's funnel).
  useEffect(() => {
    if (demo || viewAsUserId) return;
    if (!user?.id) {
      analyticsReset();
      return;
    }
    analyticsIdentify(user.id, {
      profession,
      created_at: user.created_at,
    });
  }, [demo, viewAsUserId, user?.id, user?.created_at, profession]);
  const liveData = useCardiganData(demo ? null : user, viewAsUserId, { noteCrypto });
  const demoData = useDemoData(demoProfession);
  // Demo mode returns the SAME shape as the live data layer with all
  // mutations no-oped (per the demo contract), so it's a drop-in for
  // CardiganData — the cast documents that equivalence for the typed context.
  const data: CardiganData = demo ? (demoData as unknown as CardiganData) : liveData;
  // SaaS subscription / trial gate. Skipped in demo mode (no real user)
  // and in admin "view as user" mode (the admin's own access state is
  // irrelevant to whether they can inspect another user's data — and
  // the target user's own state is read-only by virtue of viewAsUserId
  // already). When `accessExpired`, every mutation is blocked and the
  // FAB / write affordances hide; the UI surfaces a banner with a
  // "Suscribirme" CTA. Admins are exempt (see useSubscription).
  const subscription = useSubscription(demo || viewAsUserId ? null : user);
  /* Only pull out what App.jsx uses directly — everything else flows
     into context via `...data` spread in ctxValue below. */
  const {
    patients, upcomingSessions,
    loading, mutationError, clearMutationError, fetchError,
    updateSessionStatus,
    inboxUnread = 0,
    refresh,
  } = data;
  // Compose read-only: native data-layer flag (admin "view as user")
  // OR trial-expired gate. Both block writes and hide the FAB; the UI
  // distinguishes them via banner copy.
  // Escape hatch for the Playwright smoke test (e2e/notes-editor.spec.js):
  // demo mode is read-only AND null-user subscription resolves to
  // "expired", both of which would normally disable typing in the
  // editor. ?testMode=1 unlocks both — only honored in `vite --mode
  // e2e` builds, never in production, so end users can never trigger
  // it. Falls back to the normal compose otherwise.
  const testModeUnlocked = import.meta.env.MODE === "e2e"
    && typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("testMode") === "1";
  const readOnly = testModeUnlocked
    ? false
    : (data.readOnly || subscription.accessExpired);

  // App-level action sheets (payment / expense / recurring-expense /
  // quick-schedule) — state + the openers exposed on context. Extracted
  // to useActionSheets so the shell stops owning the near-identical
  // open-flag + draft boilerplate; gating (readOnly) is preserved.
  // The whole bundle threads to AppSheets as one `sheets` prop; only the
  // openers are pulled out here, since the Cardigan context value exposes
  // them app-wide (FAB / list rows / end-of-visit toast).
  const actionSheets = useActionSheets(readOnly);
  const {
    openEditPaymentModal, openRecordPaymentModal,
    openRecordExpenseModal, openEditExpenseModal,
    openRecurringExpenseSheet, openQuickSchedule, openGuidedSheet,
  } = actionSheets;

  /* ── Toast queue (single source of truth) ──
     Previously three separate toast slots (success, mutationError,
     uiToast) rendered independently, which meant rapid mutations
     could clobber their own channel and the three channels could also
     collide on screen. Now every surface pushes into one queue; the
     UI renders up to MAX_TOASTS with a stagger, oldest fading out
     first. Persistent toasts (the mutationError) don't auto-dismiss. */
  // Single toast channel (state + push/dismiss API + the data-layer
  // error→toast wiring). Extracted to useToastQueue so the shell stops
  // owning the queue plumbing; unit-tested in isolation.
  const { toasts, showToast, showSuccess, dismissToast } = useToastQueue({
    mutationError, fetchError, clearMutationError, refresh, t,
  });

  /* QuickScheduleSheet at the App level — renders once, opened from
     anywhere via openQuickSchedule(patient) on the cardigan context.
     The end-of-visit toast (fired below from onMarkCompleted) routes
     into this so the user can schedule the next consult with one tap
     from the toast, regardless of which screen they're on. */
  // Foreground toast surfacing — post-update confirmation + native
  // foreground-push relay. Extracted to useForegroundToasts.
  useForegroundToasts({ showSuccess, showToast });
  // Surface mutationError from the data layer as a persistent,
  // keyed entry in the toast queue. The `mutation-error` key makes
  // showToast de-dup: re-raising replaces the existing entry rather
  // than stacking. When mutationError clears, strip any lingering
  // entry with that key.
  // (mutation/fetch error → toast wiring lives in useToastQueue above)
  // Online/offline state — useConnectivity is the canonical hook now
  // (also consumed by OfflineBanner). Kept in the App-level context
  // for any consumer that branches on it (e.g. action gating).
  const { online } = useConnectivity();
  const pendingAgendaViewRef = useRef<Row>(null);
  const pendingExpedienteRef = useRef<Row>(null);
  // Pending note open — set by CommandPalette when a user picks a note
  // from the search results, consumed by Notes screen on mount. Mirrors
  // the pendingExpedienteRef pattern so the palette doesn't need to
  // reach into per-screen state setters.
  const pendingNoteOpenRef = useRef<Row>(null);

  // ── Referral-code URL handler (?ref=<CODE>) ──
  // The capture happens earlier in CardiganApp (before the auth
  // gate) so visitors arriving from a referral link land directly
  // on the signup sheet. By the time AppShell renders, the URL has
  // already been stripped and the code is in sessionStorage —
  // Settings → plan reads from there at checkout time. No further
  // work needed at this layer.

  const tutorial = useTutorial({ user, demo, readOnly, screen });
  // The carousel is a full-screen overlay with its own scrim, so the FAB
  // just hides while the tutorial (welcome gate or carousel) is up.
  const tutorialHidesFab = tutorial?.isActive || tutorial?.isWelcome;
  // Admin owns its own chrome (sidebar + header) and covers the
  // topbar / FAB / BottomTabs via the fixed `.admin-shell` overlay.
  // Privacy hides the FAB because the page is text-only and a
  // floating "create" action over a legal document is jarring.
  // Settings keeps the FAB — quick access to creating a patient /
  // session / payment from any screen is more convenient than the
  // theoretical noise of a floating button on a preferences page,
  // and the absence used to read as "this screen is broken" rather
  // than as a deliberate UX call. The BottomTabs MUST stay visible
  // on those screens, otherwise the user has no way to navigate
  // away. Two flags, distinct concerns. The CSS-level body:has(...)
  // rules in base.css handle the "any sheet / drawer is open" case
  // for both at once.
  //
  // Tutorial: the carousel overlay covers the whole viewport, so the FAB
  // is hidden while it (or its welcome gate) is open.
  const hideFab = localHideFab
    || tutorialHidesFab
    || screen === "admin"
    || screen === "privacy";
  const hideBottomTabs = screen === "admin" || localHideBottomTabs;
  const notifications = useNotifications(demo ? null : user);

  // The five lifecycle / engagement prompts (rating sheet, welcome-to-Pro,
  // trial reminder, passkey enroll nudge, subscription-success celebration)
  // and their localStorage-dedup + setTimeout orchestration live in
  // useEngagementPrompts; the shell just consumes the open-flags + handlers.
  const {
    ratingSheetOpen, setRatingSheetOpen,
    welcomeProOpen, closeWelcomePro, subscribeFromWelcomePro,
    welcomePaymentOpen, setWelcomePaymentOpen,
    trialReminderOpen, setTrialReminderOpen, trialReminderDays,
    trialReminderPaymentOpen, setTrialReminderPaymentOpen, subscribeFromTrialReminder,
    passkeyPromptOpen, passkeyCreating, dismissPasskeyPrompt, createPasskeyFromPrompt,
    subscriptionSuccessOpen, closeSubscriptionSuccess,
  } = useEngagementPrompts({
    demo, viewAsUserId, user, readOnly,
    subscription, tutorialState: tutorial?.state,
    upcomingSessions, patients,
    showSuccess, showToast, t,
  });

  // ── Pro-gated nav (upgrade gate + Cardi + Inbox) ──
  // requirePro(feature) opens the upgrade sheet (rendered once at App
  // level via AppOverlays); handleDrawerNav routes "cardi" through the
  // isPro gate and everything else to setScreen. Extracted to
  // useProGatedNav; guard sets + dep arrays unchanged.
  const {
    proSheetOpen, setProSheetOpen, proSheetFeature, requirePro,
    cardiOpen, setCardiOpen,
    inboxOpen, setInboxOpen,
    handleDrawerNav,
  } = useProGatedNav({ isPro: subscription.isPro, setScreen });

  const userName = demo ? "Demo" : (shownUser?.user_metadata?.full_name || shownUser?.email?.split("@")[0] || "Usuario");
  const userInitial = userName.charAt(0).toUpperCase();
  const { imageUrl: avatarImageUrl } = useAvatarUrl(demo || viewAsUserId ? null : user?.user_metadata?.avatar);

  /* ── Edge swipe to open drawer ──
     These handlers are attached via a native addEventListener with
     `passive: false` so that once we detect an intentional horizontal swipe
     from the left edge we can call e.preventDefault() on the touchmove.
     That prevents iOS Safari's native "edge-swipe-back" gesture from racing
     with our drawer open (the combo the user reported as "the drawer opens
     AND the screen goes back"). React's synthetic touch handlers are always
     passive, so this has to go through addEventListener directly.

     Coordination with in-screen horizontal swipes (Agenda day/week/month):
     we claim the global swipeCoordinator lock the moment we commit to a
     horizontal drag and release it on end/cancel. useSwipe() reads the
     lock and bails out, so even a finger that crosses the edge band
     mid-drag can't drive two animations at once. */
  const shellRef = useRef<HTMLDivElement | null>(null);
  // Floating top chrome (status bar + banners + topbar). On phones the
  // wrapper is position:absolute glass that content scrolls UNDER, so
  // .page needs to reserve its real height — measured here (banners and
  // the install prompt mount/unmount, so the height is dynamic) and
  // published as --chrome-top-h on the shell. offsetHeight (not
  // getBoundingClientRect) so the value stays in layout px and composes
  // correctly with html.cap-ios { zoom: 0.80 }.
  const chromeTopRef = useRef<HTMLDivElement | null>(null);
  const edgeRef = useRef<Row>(null);
  const drawerOpenRef = useRef(drawerOpen);
  // Screen-slide animations from bottom-tab nav play for ~500ms. If we
  // let the edge-swipe activate during that window, the user sees the
  // screen still sliding into place AND the drawer sliding in — reads
  // as "other screens are moving". The ref mirrors `direction` so the
  // native handlers (closure-scoped, effect runs once) always see the
  // current value.
  const screenSlidingRef = useRef(false);
  useEffect(() => { drawerOpenRef.current = drawerOpen; }, [drawerOpen]);
  useEffect(() => { screenSlidingRef.current = !!direction; }, [direction]);

  // Native admin redirect — if the user lands on #admin from a stale
  // deep link, the URL bar (web only), or a sticky bookmark, send
  // them straight back to home. The admin chunk wouldn't render
  // anyway (the SCREEN_MAP entry returns null on native), so this
  // prevents the user from sitting on a blank screen.
  useEffect(() => {
    if (screen === "admin" && isNative()) {
      navigate("home");
    }
  }, [screen, navigate]);

  const [swipeProgress, setSwipeProgress] = useState(0);

  // Left-edge swipe-to-open for the nav drawer (phone only). Extracted
  // to a hook so the shell stops owning ~150 lines of touch plumbing;
  // the open/commit decision is unit-tested in useEdgeSwipeGesture.
  useEdgeSwipeGesture({
    shellRef, edgeRef, drawerOpenRef, screenSlidingRef,
    isTablet, setSwipeProgress, setDrawerOpen,
  });

  // Publish the floating top chrome's height as --chrome-top-h on the
  // shell (consumed by .page padding-top, the pull-to-refresh spinner
  // offset, and the toast anchor — see base.css --chrome-top-overlap).
  useEffect(() => {
    const el = chromeTopRef.current;
    const shell = shellRef.current;
    if (!el || !shell || typeof ResizeObserver === "undefined") return;
    const apply = () => shell.style.setProperty("--chrome-top-h", `${el.offsetHeight}px`);
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => { ro.disconnect(); shell.style.removeProperty("--chrome-top-h"); };
  }, []);

  // Scroll-edge effect (iOS 26): the chrome's bottom fade-blur strip
  // only appears once content is actually scrolled under the glass —
  // at rest the chrome blends seamlessly into the page. Scroll events
  // don't bubble, so listen in the CAPTURE phase at document level and
  // filter for the active .page (recreated on every screen change).
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const sync = (t: HTMLElement | null) => {
      if (!t) return;
      shell.classList.toggle("shell--scrolled", t.scrollTop > 4);
    };
    const onScroll = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && t.classList && t.classList.contains("page")) sync(t);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, { capture: true });
  }, []);

  // New screens mount with scrollTop 0 but fire no scroll event — clear
  // the scrolled state on navigation so the edge effect doesn't stick.
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    const id = requestAnimationFrame(() => {
      const page = shell.querySelector<HTMLElement>(".page");
      shell.classList.toggle("shell--scrolled", !!page && page.scrollTop > 4);
    });
    return () => cancelAnimationFrame(id);
  }, [screen]);

  // Register the open drawer on the shared Escape stack so both the
  // Escape key and the Android hardware back button close it before
  // anything else. Phone only — at tablet+ the drawer is a persistent
  // sidebar (responsive.css makes it static), so "dismissing" it would
  // just flip state with no visual effect.
  useEscape(drawerOpen && !isTablet ? () => { setDrawerOpen(false); setSwipeProgress(0); } : null);

  // Android hardware back, app-level fallback: when no overlay consumed
  // the press (nativeBackButton.ts drained the escape stack first),
  // step back to Home from any inner screen; from Home, let the shell
  // minimize. Mirrors the platform convention (bottom-tab apps back out
  // through their root tab before backgrounding).
  useEffect(() => {
    const onHardwareBack = (e: Event) => {
      if (screen !== "home") {
        e.preventDefault();
        navigate("home");
      }
    };
    window.addEventListener("cardigan-hardware-back", onHardwareBack);
    return () => window.removeEventListener("cardigan-hardware-back", onHardwareBack);
  }, [screen, navigate]);

  const [pendingFabAction, setPendingFabAction] = useState<string | null>(null);

  // The three URL-param "launch intent" receivers (Stripe billing return,
  // PWA Web Share Target, PWA/native shortcuts) and their strip-from-URL
  // plumbing live in useLaunchParams; the shell consumes the resulting
  // shareFolderUrl. Placed after pendingFabAction since the shortcuts
  // receiver calls setPendingFabAction directly.
  const { shareFolderUrl, setShareFolderUrl } = useLaunchParams({
    demo, readOnly, user,
    setScreen, setPendingFabAction, pendingAgendaViewRef,
    showSuccess, showToast, t,
  });

  const [paletteOpen, setPaletteOpen] = useState(false);
  useKeyboardShortcuts({
    "meta+k": () => setPaletteOpen(true),
    "ctrl+k": () => setPaletteOpen(true),
    "meta+f": () => setPaletteOpen(true),
    "ctrl+f": () => setPaletteOpen(true),
    "/": () => setPaletteOpen(true),
    "meta+n": () => setPendingFabAction("patient"),
    "ctrl+n": () => setPendingFabAction("patient"),
  }, {
    enabled: !readOnly && !demo,
    leader: "g",
    leaderBindings: {
      h: () => navigate("home"),
      a: () => navigate("agenda"),
      p: () => navigate("patients"),
      f: () => navigate("finances"),
      n: () => navigate("archivo"),
    },
  });
  // (withSuccess wrapper removed — the one remaining caller
  // [deleteRecurringTemplate] no longer needs a success toast. The
  // list row disappears as confirmation, which is enough.)
  // Undo-aware delete wrapper (optimistic change → "Deshacer" toast →
  // commit on timeout / eager-commit on tab-hide). Extracted to
  // useUndoableDelete; the single dependency is the toast channel.
  const withUndoableDelete = useUndoableDelete(showToast);

  // The CardiganContext assembler — composes `...data` with the shell's
  // overrides + cross-cutting handlers (pro-gated uploadDocument, the
  // undoable-delete wrappers, onCancelSession, onMarkCompleted's episodic
  // "schedule next" prompt) into the two memoized slices the context
  // consumers read: `mainValue` (data + actions + config, stable across
  // navigation) and `uiValue` (fast-changing nav/UI state). Lives in
  // useCardiganContextValue so the shell stops owning the memo; the
  // behaviorful handlers are characterization-tested there.
  const ctxValue = useCardiganContextValue({
    data, readOnly, viewingAs: !!viewAsUserId, subscription, requirePro, withUndoableDelete,
    noteCrypto, profession, accentTheme, fontScale, userProfile, groupsEnabled, setGroupsEnabled,
    user: shownUser, userName, userInitial,
    openRecordPaymentModal, openEditPaymentModal, openRecordExpenseModal, openEditExpenseModal, openRecurringExpenseSheet,
    setHideFab, setHideBottomTabs, setScreen, admin,
    navigate, pushLayer, popLayer, removeLayer, online,
    screen, drawerOpen, setDrawerOpen, tutorial, theme, notifications, showSuccess, showToast,
    pendingFabAction, setPendingFabAction, setActivationShareOpen,
    pendingAgendaViewRef, pendingExpedienteRef, pendingNoteOpenRef,
    openQuickSchedule, openGuidedSheet, updateSessionStatus, patients, upcomingSessions, t,
  });

  // First-time user gate: a 2-step onboarding wizard before mounting
  // the main shell. Demo mode and admin "view as user" mode bypass —
  // the former never has a user, the latter is read-only and the
  // target user already has a profile. The brief loading window
  // falls through to the main shell (with DEFAULT_PROFESSION);
  // existing users have a backfilled row so they see no flash.
  //
  // Step 1 (ProfessionOnboarding): shown when profession is null.
  //   Triggered for any user with no row yet OR with a row missing
  //   profession. Persists profession on submit.
  //
  // Step 2 (SignupSourceStep): shown when profession is set but
  //   signup_source_recorded_at is null AND the user signed up at
  //   or after SIGNUP_SOURCE_CUTOFF_ISO. Cutoff exists so existing
  //   users (created before this feature shipped) aren't backfill-
  //   prompted with a question they can only answer poorly from
  //   memory. Persists source on submit.
  const eligibleForSourcePrompt = (() => {
    if (!user?.created_at) return false;
    const createdAt = new Date(user.created_at).getTime();
    const cutoff = new Date(SIGNUP_SOURCE_CUTOFF_ISO).getTime();
    return createdAt >= cutoff;
  })();
  if (
    !demo
    && !viewAsUserId
    && user
    && !userProfile.loading
    && userProfile.profession === null
  ) {
    return (
      <Suspense fallback={<AuthSplash />}>
        <ProfessionOnboarding
          onSelect={(p) => userProfile.createProfile(p)}
          onSignOut={signOut}
        />
      </Suspense>
    );
  }
  if (
    !demo
    && !viewAsUserId
    && user
    && !userProfile.loading
    && userProfile.profession !== null
    && !userProfile.signupSourceRecordedAt
    && eligibleForSourcePrompt
  ) {
    return (
      <Suspense fallback={<AuthSplash />}>
        <SignupSourceStep
          onSubmit={(payload: Row) => userProfile.setSignupSource(payload)}
          onSignOut={signOut}
        />
      </Suspense>
    );
  }

  const screenMap: Record<string, React.ReactNode> = {
    home: <Home setScreen={setScreen} userName={userName} />,
    agenda: <Agenda />,
    patients: <Patients />,
    groups: <Groups />,
    finances: <Finances />,
    archivo: <Archivo />,
    settings: viewAsUserId
      ? <ViewedAccountPanel name={userName} email={shownUser?.email} detail={viewed.detail} error={viewed.error} />
      : <Settings user={user} signOut={signOut} refreshUser={refreshUser} />,
    privacy: <PrivacyPolicy />,
    // Native-gated: admin only renders on web. On native the topbar
    // admin button opens cardigan.mx in Safari instead, so this
    // branch is unreachable in normal use — but the gate stops a
    // deep-link / hash-typing edge case from rendering a broken
    // surface and prevents the admin chunk from being downloaded.
    admin: admin && !readOnly && !isNative() ? (
      <AdminLayout
        currentAdminId={user?.id}
        onOpenPalette={() => setPaletteOpen(true)}
        onViewAs={(uid: string) => {
          // Snapshot the admin hash so the read-only banner's exit
          // path can restore it (e.g. #admin/users/<uid>).
          viewAsOriginHashRef.current = typeof window !== "undefined"
            ? window.location.hash
            : null;
          setViewAsUserId(uid);
          navigate("home");
        }}
        onLeaveAdmin={() => navigate("home")}
      />
    ) : <Home setScreen={setScreen} userName={userName} />,
  };

  return (
    <CardiganProvider mainValue={ctxValue.mainValue} uiValue={ctxValue.uiValue}>
    <div className="shell" ref={shellRef}>
      {/* Skip-to-main-content link — visually hidden until it receives
          focus, at which point it materializes in the top-left corner.
          Lets keyboard users (and switch-control users) jump past the
          topbar, drawer, and bottom-tabs to the page content with one
          Tab + Enter, instead of tabbing through every nav button on
          every page change. */}
      <a href="#main-content" className="skip-link">
        {t("a11y.skipToMain") || "Saltar al contenido"}
      </a>
      <AppOverlays
        demo={demo}
        readOnly={readOnly}
        user={user}
        viewAsUserId={viewAsUserId}
        noteCrypto={noteCrypto}
        cryptoGateDismissed={cryptoGateDismissed}
        setCryptoGateDismissed={setCryptoGateDismissed}
        subscription={subscription}
        welcomeProOpen={welcomeProOpen}
        closeWelcomePro={closeWelcomePro}
        subscribeFromWelcomePro={subscribeFromWelcomePro}
        welcomePaymentOpen={welcomePaymentOpen}
        setWelcomePaymentOpen={setWelcomePaymentOpen}
        proSheetOpen={proSheetOpen}
        proSheetFeature={proSheetFeature}
        setProSheetOpen={setProSheetOpen}
        cardiOpen={cardiOpen}
        setCardiOpen={setCardiOpen}
        inboxOpen={inboxOpen}
        setInboxOpen={setInboxOpen}
        trialReminderOpen={trialReminderOpen}
        trialReminderDays={trialReminderDays}
        subscribeFromTrialReminder={subscribeFromTrialReminder}
        setTrialReminderOpen={setTrialReminderOpen}
        passkeyPromptOpen={passkeyPromptOpen}
        passkeyCreating={passkeyCreating}
        createPasskeyFromPrompt={createPasskeyFromPrompt}
        dismissPasskeyPrompt={dismissPasskeyPrompt}
        trialReminderPaymentOpen={trialReminderPaymentOpen}
        setTrialReminderPaymentOpen={setTrialReminderPaymentOpen}
        subscriptionSuccessOpen={subscriptionSuccessOpen}
        closeSubscriptionSuccess={closeSubscriptionSuccess}
        activationShareOpen={activationShareOpen}
        setActivationShareOpen={setActivationShareOpen}
        ratingSheetOpen={ratingSheetOpen}
        setRatingSheetOpen={setRatingSheetOpen}
        shareFolderUrl={shareFolderUrl}
        setShareFolderUrl={setShareFolderUrl}
        showSuccess={showSuccess}
        t={t}
      />
      <Suspense fallback={null}>
        <Drawer screen={screen} setScreen={handleDrawerNav} onClose={() => { setDrawerOpen(false); setSwipeProgress(0); }}
          user={shownUser} viewingAs={!!viewAsUserId} signOut={signOut} open={drawerOpen} swipeProgress={swipeProgress}
          onReportBug={user && !demo && !readOnly ? () => { setDrawerOpen(false); setSwipeProgress(0); setBugReportOpen(true); } : undefined} />
      </Suspense>

      {/* tabIndex={-1} is what actually makes the skip-link work: a
          plain <div> with id="main-content" wouldn't accept programmatic
          focus, so the browser would update the URL hash but the
          user's tab order would stay where it was. -1 means "focusable
          via .focus() / hash navigation, but not in the normal tab
          sequence" — exactly the contract we want. */}
      <div className="main-content" id="main-content" tabIndex={-1}>
        {/* Floating top chrome — ONE glass layer wrapping the status
            bar, banners, install prompt, and topbar. On phones it's
            position:absolute so page content scrolls under the glass
            (base.css .app-chrome-top); children must NOT carry their
            own backdrop-filter (WebKit mis-composites stacked glass —
            same bug as the sheet/tab-pill :has() rule). Height is
            measured into --chrome-top-h by the effect above. */}
        <div className="app-chrome-top" ref={chromeTopRef}>
        <div className="status-bar" />

        {/* Dismissible, one-time iOS-Safari hint pointing users to the
            home-screen PWA — the only way to escape Safari's bottom
            toolbar (a website can't hide it). Renders nothing in the
            installed PWA, the native shell, on Android, or once dismissed
            (localStorage). Self-gated; safe to mount unconditionally. */}
        <InstallPrompt />


        <AppBanners
          demo={demo}
          demoHasAccount={demoHasAccount}
          viewAsUserId={viewAsUserId}
          viewedName={userName}
          subscription={subscription}
          demoProfession={demoProfession}
          setDemoProfession={setDemoProfession}
          signOut={signOut}
          setViewAsUserId={setViewAsUserId}
          viewAsOriginHashRef={viewAsOriginHashRef}
          setScreen={setScreen}
          navigate={navigate}
          t={t}
        />

        {/* Offline + mutation-queue surface. Renders when offline OR
            when the queue has pending entries (e.g. flushing right
            after reconnect). The banner itself is enough feedback —
            we used to fire a "X cambios guardados" success toast on
            every drain, but routine online enqueues (snapshots, tag
            links) tripped it too, carpet-bombing the editor with
            toasts that the header "Guardando…/Guardado" indicator
            already covered. The banner's headline ("Sincronizando…"
            then disappearing) is the offline-recovery signal. */}
        <OfflineBanner />

        <AppTopbar
          drawerOpen={drawerOpen}
          setDrawerOpen={setDrawerOpen}
          prefetchDrawer={drawerImport}
          readOnly={readOnly}
          setPaletteOpen={setPaletteOpen}
          navigate={navigate}
          screen={screen}
          setInboxOpen={setInboxOpen}
          inboxUnread={inboxUnread}
          refresh={refresh}
          admin={admin}
          userInitial={userInitial}
          avatarImageUrl={avatarImageUrl}
          t={t}
        />
        </div>
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
        <PullToRefresh onRefresh={refresh}>
          <div style={{
            flex: 1, minHeight: 0, display: "flex", flexDirection: "column",
            transition: direction ? "none" : undefined,
            animation: direction === "left" ? "screenSlideLeft 0.5s var(--ease-spring)" :
                       direction === "right" ? "screenSlideRight 0.5s var(--ease-spring)" : undefined,
          }}>
            <SkeletonCrossfade
              showContent={!(loading && patients.length === 0)}
              skeletonScreen={screen}
            >
              {/* Suspense boundary for the lazy screen chunks. The
                  fallback is the same per-screen LoadingSkeleton the
                  data-loading path uses, so a chunk-fetch flash and
                  a data-fetch flash look identical to the user. */}
              <Suspense fallback={<LoadingSkeleton screen={screen} />}>
                {/* Per-screen error boundary — a crash in one screen
                    (e.g. Notes) renders a contained "Reintentar" card
                    instead of blanking the whole app via the root
                    boundary. Keyed on `screen` so navigating away
                    auto-resets it (and on the viewed user, so no open
                    patient or filter carries over from one account to
                    another); the contained retry re-mounts in
                    place. Groups disabled → a deep-link / stale hash to
                    #groups falls back to Home so the feature is inert. */}
                <ErrorBoundary inline name={`screen:${screen}`} key={`${screen}:${viewAsUserId || ""}`}>
                  {screenMap[(screen === "groups" && !groupsEnabled) ? "home" : screen]}
                </ErrorBoundary>
              </Suspense>
            </SkeletonCrossfade>
          </div>
        </PullToRefresh>
        <AppSheets
          sheets={actionSheets}
          shell={{
            readOnly, demo, user, admin, screen, showSuccess,
            hideFab, hideBottomTabs,
            paletteOpen, setPaletteOpen, viewAsOriginHashRef, setViewAsUserId, navigate,
            bugReportOpen, setBugReportOpen,
          }}
        />
      </div>
    </div>
    </CardiganProvider>
  );
}
