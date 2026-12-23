import { useEffect, useState, useRef, lazy, Suspense } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useCustomAuth } from './hooks/useCustomAuth';
import { useGetCallerUserProfile } from './hooks/useQueries';
import { useSocket } from './hooks/useSocket';
import { OfflineBanner, getIsOnline, checkBackendHealth } from './hooks/useOnlineStatus';
import MaintenancePage from './components/MaintenancePage';
import { apiFetch } from './lib/backendConfig';
import { ThemeProvider, useTheme } from 'next-themes';
import { Toaster } from '@/components/ui/sonner';

// Page lazy loading for optimal bundle size and initial load speed
const LandingPage = lazy(() => import('./pages/LandingPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const SuperAdminDashboard = lazy(() => import('./pages/SuperAdminDashboard'));

function PageLoader({ message = 'Loading...' }) {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-[#F5FAF5] dark:bg-[#071117] text-[#183B2B] dark:text-[#F8FAFC] transition-colors">
      <div className="text-center space-y-4 px-6">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-[#087A57] dark:border-[#10B981] border-t-transparent mx-auto" />
        <p className="text-sm font-semibold !text-[#183B2B] dark:!text-[#F8FAFC]">{message}</p>
      </div>
    </div>
  );
}

function migrateLegacyThemeStorage() {
  if (typeof window === 'undefined') return;
  try {
    const unified = localStorage.getItem('regen_theme');
    if (unified === 'light' || unified === 'dark' || unified === 'system') return;
    const legacyLanding = localStorage.getItem('regen_landing_theme');
    const legacyApp = localStorage.getItem('theme');
    const initial =
      legacyLanding === 'light' || legacyLanding === 'dark'
        ? legacyLanding
        : legacyApp === 'light' || legacyApp === 'dark'
        ? legacyApp
        : 'dark';
    localStorage.setItem('regen_theme', initial);
  } catch {
    // ignore storage errors
  }
}

migrateLegacyThemeStorage();

export default function App() {
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="dark"
      enableSystem
      storageKey="regen_theme"
    >
      <AppContent />
      <Toaster />
    </ThemeProvider>
  );
}

function AppContent() {
  const queryClient = useQueryClient();
  const { identity, isLoggingIn: isInitializing, logout } = useCustomAuth();
  const { data: userProfile, isLoading: profileLoading, isFetched, error: profileError } = useGetCallerUserProfile();
  const [isMaintenance, setIsMaintenance] = useState(false);
  const { theme, resolvedTheme, setTheme } = useTheme();
  const activeTheme = (resolvedTheme || theme) === 'light' ? 'light' : 'dark';
  const [showLoginPage, setShowLoginPage] = useState(() =>
    typeof window !== 'undefined' ? window.location.pathname.startsWith('/login') : false
  );
  const isMaintenanceRef = useRef(false);
  isMaintenanceRef.current = isMaintenance;

  useEffect(() => {
    try {
      localStorage.setItem('regen_landing_theme', activeTheme);
    } catch {
      // ignore storage errors
    }
  }, [activeTheme]);

  const toggleGlobalTheme = () => {
    setTheme(activeTheme === 'dark' ? 'light' : 'dark');
  };

  useEffect(() => {
    const onPopState = () => {
      setShowLoginPage(window.location.pathname.startsWith('/login'));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateToLogin = () => {
    if (typeof window !== 'undefined') {
      if (!window.location.pathname.startsWith('/login')) {
        window.history.pushState(null, '', '/login');
      }
      window.scrollTo(0, 0);
    }
    setShowLoginPage(true);
  };

  // Real-time data sync via WebSocket (connects when auth_token exists)
  useSocket();

  useEffect(() => {
    let active = true;

    const onMaintenanceEvent = async () => {
      if (!active) return;
      try {
        const resp = await apiFetch('/api/system/maintenance', { cache: 'no-store' });
        const data = await resp.json().catch(() => ({}));
        if (resp.status === 503 || data?.maintenance === true) {
          if (active) setIsMaintenance(true);
        } else {
          if (active) setIsMaintenance(false);
        }
      } catch (err) {
        // Do not falsely trigger maintenance on momentary client fetch errors
        console.warn('Maintenance check query failed:', err);
      }
    };
    window.addEventListener('server-maintenance', onMaintenanceEvent);

    const checkMaintenance = async () => {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 4000);
        const resp = await apiFetch('/api/system/maintenance', {
          cache: 'no-store',
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (!resp.ok) {
          if (active && resp.status === 503) {
            setIsMaintenance(true);
          }
          return;
        }

        const data = await resp.json().catch(() => ({}));
        if (data && data.maintenance === true) {
          if (active) {
            setIsMaintenance(true);
          }
        } else {
          if (active) {
            setIsMaintenance(prev => {
              if (prev) {
                // Service restored! Automatically re-validate and fetch profile/app state
                queryClient.invalidateQueries();
              }
              return false;
            });
          }
        }
      } catch (e) {
        // Do not falsely trigger maintenance on momentary client-side fetch timeouts
      }
    };

    checkMaintenance();
    const interval = setInterval(checkMaintenance, 1500);
    return () => {
      active = false;
      window.removeEventListener('server-maintenance', onMaintenanceEvent);
      clearInterval(interval);
    };
  }, [queryClient]);

  const hasToken = typeof window !== 'undefined' ? !!localStorage.getItem('auth_token') : false;
  const isAuthenticated = !!identity && hasToken;
  const resetToken = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('resetToken') : null;

  useEffect(() => {
    if (resetToken && isAuthenticated) {
      logout();
    }
  }, [resetToken, isAuthenticated, logout]);

  useEffect(() => {
    if (!isAuthenticated) return;
    // CRITICAL: Never log out during maintenance mode or when offline
    if (isMaintenance || !getIsOnline()) return;

    if (profileError) {
      if (profileError?.status === 403) {
        // HTTP 403 is an authorization error for the operation, NOT an expired session
        return;
      }
      const msg = String(profileError?.message || '').toLowerCase();
      // Only logout on authentic 401 Unauthorized or invalid session, NEVER on 403 / maintenance / 503 / connection errors
      if (profileError?.status === 401 || msg.includes('invalid session') || msg.includes('unauthorized')) {
        logout();
      }
      return;
    }

    if (isFetched && !profileLoading && !userProfile && !profileError) {
      const timer = setTimeout(async () => {
        if (isMaintenanceRef.current || userProfile || !getIsOnline()) return;
        const backendUp = await checkBackendHealth();
        if (backendUp && !isMaintenanceRef.current && !userProfile) {
          logout();
        }
      }, 1500);
      return () => clearTimeout(timer);
    }
  }, [isAuthenticated, isMaintenance, profileError, isFetched, profileLoading, userProfile, logout]);

  const isSuperAdminPath = typeof window !== 'undefined' ? window.location.pathname.startsWith('/superadmin') : false;

  if (isSuperAdminPath) {
    if (typeof window !== 'undefined') {
      sessionStorage.removeItem('portal_view');
    }
    return (
      <>
        <OfflineBanner onReconnect={() => queryClient.invalidateQueries()} />
        <Suspense fallback={<PageLoader message="Loading SuperAdmin..." />}>
          <SuperAdminDashboard />
        </Suspense>
      </>
    );
  }

  if (isMaintenance) {
    return <MaintenancePage />;
  }

  // Show loading state while initializing
  if (isInitializing) {
    return <PageLoader message="Initializing..." />;
  }

  if (resetToken) {
    return (
      <Suspense fallback={<PageLoader message="Loading..." />}>
        <LoginPage resetToken={resetToken} />
      </Suspense>
    );
  }

  // Show Landing Page on / and Login Page on /login when not authenticated
  if (!isAuthenticated) {
    if (!showLoginPage) {
      return (
        <Suspense fallback={<PageLoader message="Loading ReGen..." />}>
          <LandingPage
            onNavigateToLogin={navigateToLogin}
            theme={activeTheme}
            onToggleTheme={toggleGlobalTheme}
          />
        </Suspense>
      );
    }
    return (
      <Suspense fallback={<PageLoader message="Loading..." />}>
        <LoginPage />
      </Suspense>
    );
  }

  const showDashboard = isAuthenticated && isFetched && !!userProfile;

  // Show loading while fetching profile
  if (profileLoading || (isAuthenticated && !isFetched)) {
    return <PageLoader message="Loading workspace..." />;
  }

  if (showDashboard) {
    if (typeof window !== 'undefined') {
      if (window.location.search.includes('view=ems')) {
        sessionStorage.setItem('portal_view', 'ems');
      } else if (window.location.pathname.startsWith('/superadmin')) {
        sessionStorage.removeItem('portal_view');
      }
    }
    const isEmsMode = typeof window !== 'undefined' && (
      window.location.search.includes('view=ems') ||
      sessionStorage.getItem('portal_view') === 'ems'
    );

    if (userProfile?.role === 'param' && !isEmsMode) {
      if (typeof window !== 'undefined' && !window.location.pathname.startsWith('/superadmin')) {
        window.history.replaceState(null, '', '/superadmin');
      }
      return (
        <>
          <OfflineBanner onReconnect={() => queryClient.invalidateQueries()} />
          <Suspense fallback={<PageLoader message="Loading SuperAdmin..." />}>
            <SuperAdminDashboard />
          </Suspense>
        </>
      );
    }

    return (
      <>
        <OfflineBanner onReconnect={() => queryClient.invalidateQueries()} />
        <Suspense fallback={<PageLoader message="Loading Dashboard..." />}>
          <Dashboard userProfile={userProfile} />
        </Suspense>
      </>
    );
  }

  // Authenticated: show loading while restoring session and fetching profile
  if (isAuthenticated) {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="text-center">
          <div className="mb-4 h-12 w-12 animate-spin rounded-full border-4 border-primary border-t-transparent mx-auto" />
          <p className="text-muted-foreground">Connecting to services...</p>
        </div>
      </div>
    );
  }

  return (
    <Suspense fallback={<PageLoader message="Loading..." />}>
      <LoginPage />
    </Suspense>
  );
}
