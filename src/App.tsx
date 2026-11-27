import { useEffect, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signOut } from 'firebase/auth';
import { auth } from './lib/firebase.ts';
import { ensureFirestoreUserProfile } from './services/dataService.ts';
import type { UserProfile } from './types.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthModal } from './components/AuthModal.tsx';
import { DashboardShell } from './components/DashboardShell.tsx';
import { PublicQrView } from './components/PublicQrView.tsx';

function parseRoute(pathname: string): { type: 'landing' | 'dashboard' | 'public'; publicId?: string } {
  const match = pathname.match(/^\/p\/([a-zA-Z0-9_-]+)\/?$/);
  if (match) {
    return { type: 'public', publicId: decodeURIComponent(match[1]) };
  }
  if (pathname.startsWith('/dashboard') || pathname.startsWith('/admin')) {
    return { type: 'dashboard' };
  }
  return { type: 'landing' };
}

export default function App() {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? window.location.pathname : '/'
  );
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [authToken, setAuthToken] = useState<string>('');
  const [authReady, setAuthReady] = useState(false);
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);

  // Sync browser back/forward navigation
  useEffect(() => {
    const handlePop = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  // Listen to persistent Firebase Auth sessions
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const token = await fbUser.getIdToken();
          const profile = await ensureFirestoreUserProfile(
            fbUser.uid,
            fbUser.email || '',
            fbUser.displayName || 'Business Owner',
            fbUser.emailVerified
          );
          setUserProfile(profile);
          setAuthToken(token);
        } catch (err) {
          console.error('Failed to sync Firebase user profile:', err);
        }
      }
      setAuthReady(true);
    });

    // signInWithRedirect returns to the current URL. When Google returns a
    // credential to the landing route, move the signed-in user to the dashboard.
    void getRedirectResult(auth)
      .then((result) => {
        if (result?.user && window.location.pathname === '/') {
          window.history.replaceState({}, '', '/dashboard');
          setPathname('/dashboard');
        }
      })
      .catch((err) => {
        console.error('Google redirect sign-in could not be completed:', err);
      });

    return () => unsub();
  }, []);

  const navigate = (nextPath: string) => {
    if (typeof window !== 'undefined' && window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setPathname(nextPath);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  const handleLogout = async () => {
    if (userProfile?.authProvider === 'firebase') {
      await signOut(auth).catch(() => {});
    }
    setUserProfile(null);
    setAuthToken('');
    navigate('/');
  };

  const route = parseRoute(pathname);

  return (
    <ErrorBoundary>
      {route.type === 'public' && route.publicId ? (
        <PublicQrView publicId={route.publicId} onNavigateHome={() => navigate('/')} />
      ) : route.type === 'dashboard' && userProfile ? (
        <DashboardShell
          profile={userProfile}
          authToken={authToken}
          onProfileUpdated={(updated) => setUserProfile(updated)}
          onLogout={() => void handleLogout()}
          onOpenPublic={(publicId) => navigate(`/p/${publicId}`)}
          onGoHome={() => navigate('/')}
        />
      ) : (
        <>
          <LandingPage
            currentUser={userProfile}
            onOpenAuth={(mode) => setAuthModalMode(mode)}
            onGoToDashboard={() => navigate('/dashboard')}
            onOpenPublicSample={(publicId) => navigate(`/p/${publicId}`)}
          />

          {route.type === 'dashboard' && authReady && !userProfile && !authModalMode && (
            <AuthModal
              initialMode="login"
              onClose={() => navigate('/')}
              onAuthenticated={(profile, token) => {
                setUserProfile(profile);
                setAuthToken(token);
                setAuthModalMode(null);
                navigate('/dashboard');
              }}
            />
          )}

          {authModalMode && (
            <AuthModal
              initialMode={authModalMode}
              onClose={() => setAuthModalMode(null)}
              onAuthenticated={(profile, token) => {
                setUserProfile(profile);
                setAuthToken(token);
                setAuthModalMode(null);
                navigate('/dashboard');
              }}
            />
          )}
        </>
      )}
    </ErrorBoundary>
  );
}
