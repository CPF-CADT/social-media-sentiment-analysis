import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  Cpu,
  FileDown,
  Film,
  FlaskConical,
  GitCompare,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  Settings,
  Shield,
  WifiOff,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { apiClient, DATA_MODE, isServerDemoMode, subscribeAuth } from '../api';
import { useOnlineStatus } from '../hooks/useEnvironmentStatus';
import { useAuthState } from './AuthGuard';
import { OnboardingModal } from './OnboardingModal';
import { RouteErrorBoundary } from './StateBlocks';

const LazyMockScenarioBar = __ALLOW_MOCK__
  ? lazy(() =>
      import('./MockScenarioBar').then((m) => ({ default: m.MockScenarioBar }))
    )
  : null;

type NavItem = {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end: boolean;
};

type NavGroup = {
  heading: string;
  items: NavItem[];
};

export function AppLayout() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthState();
  const isOnline = useOnlineStatus();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [serverDemo, setServerDemo] = useState(() => isServerDemoMode());
  const mainRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    return subscribeAuth(() => {
      setServerDemo(isServerDemoMode());
    });
  }, []);

  const healthQuery = useQuery({
    queryKey: ['health'],
    queryFn: () => apiClient.getHealth(),
    staleTime: 15_000,
    refetchInterval: 15000,
    retry: 1,
  });

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => apiClient.getMe(),
    enabled: Boolean(user),
    staleTime: 60_000,
  });

  const activeUser = meQuery.data ?? user;
  const isDemoMode = DATA_MODE === 'mock';
  const isBackendDemo = !isDemoMode && (serverDemo || healthQuery.data?.mode === 'demo');

  const navGroups: NavGroup[] = [
    {
      heading: 'Workspace',
      items: [
        { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
        { to: '/videos', label: 'My Videos', icon: Film, end: false },
        { to: '/add', label: 'Add Videos', icon: PlusCircle, end: true },
      ],
    },
    {
      heading: 'Intelligence',
      items: [
        { to: '/analytics', label: 'Analytics', icon: Activity, end: true },
        { to: '/compare', label: 'Compare', icon: GitCompare, end: true },
        { to: '/history', label: 'History', icon: History, end: true },
        { to: '/reports', label: 'Reports', icon: FileDown, end: true },
      ],
    },
    {
      heading: 'Tools',
      items: [
        { to: '/try', label: 'Try the Model', icon: FlaskConical, end: true },
        { to: '/model', label: 'Model & Health', icon: Cpu, end: true },
      ],
    },
    {
      heading: 'Account',
      items: [{ to: '/settings', label: 'Settings', icon: Settings, end: true }],
    },
  ];

  if (activeUser?.role === 'admin') {
    navGroups.push({
      heading: 'Administration',
      items: [{ to: '/admin', label: 'Admin', icon: Shield, end: false }],
    });
  }

  // Close mobile drawer and move focus to page heading on route change
  useEffect(() => {
    setMobileMenuOpen(false);
    const timer = window.setTimeout(() => {
      const heading = mainRef.current?.querySelector('h1');
      if (heading instanceof HTMLElement) {
        if (!heading.hasAttribute('tabindex')) {
          heading.setAttribute('tabindex', '-1');
        }
        heading.focus({ preventScroll: true });
      }
    }, 30);
    return () => window.clearTimeout(timer);
  }, [location.pathname]);

  const [logoutError, setLogoutError] = useState(false);
  const handleSignOut = async () => {
    try {
      await apiClient.logout();
    } catch {
      setLogoutError(true);
      setMobileMenuOpen(false);
      return;
    }
    queryClient.clear();
    navigate('/login', { replace: true });
  };

  const health = healthQuery.data;
  const healthStatusLabel = healthQuery.isError ? 'API unavailable'
    : !health ? 'Checking API…'
    : health.checks?.database === 'unavailable' ? 'API connected · Database unavailable'
    : health.checks?.redis === 'unavailable' ? 'API connected · Redis unavailable'
    : health.checks?.reconciler === 'unavailable' ? 'API connected · Dispatcher offline'
    : health.workers?.score === 'unavailable' ? 'API connected · Scoring worker offline'
    : 'API connected';
  const healthDotColor = healthQuery.isError || health?.status === 'unavailable'
    ? 'bg-[#9c2b1e]' : health?.status === 'ok' ? 'bg-[#3dbb87]' : 'bg-[#e8893a]';

  const renderNavLinks = (onNavigate?: () => void) => (
    <div className="space-y-5">
      {navGroups.map((group) => (
        <div key={group.heading} className="space-y-1">
          <p className="px-3.5 text-[11px] font-semibold uppercase tracking-wider text-[#71817b]">
            {group.heading}
          </p>
          {group.items.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                [
                  'flex items-center gap-3 rounded-xl px-3.5 py-2 text-[13.5px] font-medium transition-colors duration-150 whitespace-nowrap',
                  isActive
                    ? 'bg-white text-[#15211d] border border-[#e8eeeb] shadow-[0_1px_3px_rgba(21,33,29,0.05)]'
                    : 'text-[#51605b] border border-transparent hover:bg-white/60 hover:text-[#15211d]',
                ].join(' ')
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    className={`h-[17px] w-[17px] shrink-0 ${
                      isActive ? 'text-[#1f9d74]' : 'text-[#71817b]'
                    }`}
                    aria-hidden="true"
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      ))}
    </div>
  );

  return (
    <div className="min-h-screen bg-[#fbfcfb] text-[#15211d] flex flex-col lg:flex-row">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#1f9d74] focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-white"
      >
        Skip to main content
      </a>

      {/* Desktop Left Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden lg:flex lg:w-[258px] lg:shrink-0 lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-[#f4f8f5] border-r border-[#e8eeeb] overflow-y-auto"
      >
        <div className="px-6 pt-6 pb-5">
          <NavLink
            to="/"
            className="inline-flex items-center gap-2.5 text-[#15211d] focus-visible:rounded-lg whitespace-nowrap"
          >
            <span
              className="flex h-9 w-9 items-center justify-center rounded-[10px] bg-[#1f9d74] text-white shrink-0"
              aria-hidden="true"
            >
              <BarChart3 className="h-5 w-5" />
            </span>
            <span className="font-display text-[19px] font-bold tracking-tight whitespace-nowrap">
              Creator Insights
            </span>
          </NavLink>
        </div>

        <nav aria-label="Workspace sections" className="flex-1 px-4 pb-4">
          {renderNavLinks()}
        </nav>

        <div className="p-4 border-t border-[#e8eeeb] space-y-3">
          {(isDemoMode || isBackendDemo) && (
            <div
              role="status"
              className="rounded-xl border border-[#1f9d74]/25 bg-[#1f9d74]/8 px-3.5 py-2.5"
            >
              <p className="text-[12px] font-semibold text-[#146c4b]">
                {isDemoMode ? 'Demo data — not real analysis results' : 'Server is in demo mode'}
              </p>
              {isDemoMode && LazyMockScenarioBar && (
                <Suspense fallback={null}>
                  <LazyMockScenarioBar />
                </Suspense>
              )}
            </div>
          )}

          {activeUser && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#e8eeeb] bg-white px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[13px] font-semibold text-[#15211d]">
                  {activeUser.display_name}
                </p>
                <p className="truncate text-[11px] text-[#71817b]">
                  {activeUser.role === 'admin' ? 'Admin' : activeUser.email}
                </p>
              </div>
              <button
                type="button"
                onClick={handleSignOut}
                aria-label="Sign out"
                title="Sign out"
                className="rounded-lg p-1.5 text-[#71817b] hover:bg-[#f4f8f5] hover:text-[#15211d] transition-colors shrink-0"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div
            className="flex flex-col gap-1 px-1 text-[12px] text-[#51605b]"
            aria-label="Service health"
          >
            <span className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${healthDotColor}`} aria-hidden="true" />
              <span>{healthStatusLabel}</span>
            </span>
            <span className="font-mono text-[11px] text-[#71817b]">
              {healthQuery.isError ? 'Model status unknown' : health?.model_state ? 'Model · ' + health.model_state : health?.model_version ?? 'Checking model…'}
            </span>
          </div>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#e8eeeb] bg-[#f4f8f5]/95 backdrop-blur-sm px-4">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileMenuOpen}
            className="rounded-lg p-1.5 text-[#15211d] hover:bg-white/70"
          >
            <Menu className="h-5 w-5" aria-hidden="true" />
          </button>

          <NavLink
            to="/"
            className="inline-flex items-center gap-2 text-[#15211d] whitespace-nowrap shrink-0"
          >
            <span
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#1f9d74] text-white shrink-0"
              aria-hidden="true"
            >
              <BarChart3 className="h-4 w-4" />
            </span>
            <span className="font-display text-[16px] font-bold tracking-tight whitespace-nowrap">
              Creator Insights
            </span>
          </NavLink>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {activeUser && (
            <button
              type="button"
              onClick={handleSignOut}
              aria-label="Sign out"
              className="rounded-lg border border-[#e8eeeb] bg-white px-2.5 py-1 text-[12px] font-medium text-[#51605b]"
            >
              Sign out
            </button>
          )}
        </div>
      </header>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 lg:hidden flex"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileMenuOpen(false);
          }}
        >
          <div className="fixed inset-0 bg-[#15211d]/40" onClick={() => setMobileMenuOpen(false)} />
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
            className="relative z-10 flex w-72 max-w-[85vw] flex-col bg-[#f4f8f5] border-r border-[#e8eeeb] h-full overflow-y-auto p-4"
          >
            <div className="flex items-center justify-between pb-4 border-b border-[#e8eeeb]">
              <span className="font-display text-[17px] font-bold text-[#15211d]">
                Creator Insights
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="rounded-lg p-1.5 text-[#71817b] hover:bg-white"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <nav className="flex-1 py-4">{renderNavLinks(() => setMobileMenuOpen(false))}</nav>
            {isDemoMode && LazyMockScenarioBar && (
              <div className="border-t border-[#e8eeeb] pt-3">
                <Suspense fallback={null}>
                  <LazyMockScenarioBar />
                </Suspense>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <main
        ref={mainRef}
        id="main-content"
        className="flex-1 lg:pl-[258px] pb-20 lg:pb-10"
      >
        {health?.model_version?.startsWith('provisional-fasttext-') && (
          <div role="status" className="bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-950">
            Provisional FastText · Private test only · Accuracy unverified · {health.model_version}
          </div>
        )}
        {(isDemoMode || isBackendDemo) && (
          <div
            role="status"
            className="border-b border-[#1f9d74]/20 bg-[#1f9d74]/8 px-4 py-2 text-center text-[12.5px] font-medium text-[#146c4b]"
          >
            {isDemoMode
              ? 'Demo data — not real analysis results'
              : 'Server is in demo mode'}
          </div>
        )}

        {!isOnline && (
          <div
            role="alert"
            className="border-b border-[#e8893a]/30 bg-[#e8893a]/12 px-4 py-2 flex items-center justify-center gap-2 text-[13px] font-medium text-[#9c4c11]"
          >
            <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>You appear to be offline. Data requests may fail until connection returns.</span>
          </div>
        )}

        <div className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
          <RouteErrorBoundary key={location.pathname}>
            {logoutError && <p role="alert" className="ci-card p-4 text-[#9c2b1e]">
              Sign out could not be confirmed. Check your connection and try again.
            </p>}
            <Outlet context={{ isDemoMode: isDemoMode || isBackendDemo }} />
          </RouteErrorBoundary>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile quick navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 border-t border-[#e8eeeb] bg-white/95 backdrop-blur-sm"
      >
        <div className="grid grid-cols-4 h-16">
          {[
            { to: '/', label: 'Overview', icon: LayoutDashboard, end: true },
            { to: '/videos', label: 'My Videos', icon: Film, end: false },
            { to: '/add', label: 'Add Videos', icon: PlusCircle, end: true },
            { to: '/try', label: 'Try Model', icon: FlaskConical, end: true },
          ].map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                [
                  'flex flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-colors whitespace-nowrap',
                  isActive ? 'text-[#1f9d74]' : 'text-[#71817b] hover:text-[#15211d]',
                ].join(' ')
              }
            >
              <Icon className="h-5 w-5 shrink-0" aria-hidden="true" />
              <span className="truncate max-w-full">{label}</span>
            </NavLink>
          ))}
        </div>
      </nav>

      {activeUser && activeUser.onboarding_completed === false && (
        <OnboardingModal
          open={true}
          onCompleted={() => {
            void queryClient.invalidateQueries({ queryKey: ['me'] });
          }}
        />
      )}
    </div>
  );
}
