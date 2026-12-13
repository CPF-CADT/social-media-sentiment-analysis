import { lazy, Suspense } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppLayout } from './components/AppLayout';
import { RequireAdmin, RequireAuth, SessionBootstrap } from './components/AuthGuard';
import { SkeletonBlock } from './components/StateBlocks';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() =>
  import('./pages/RegisterPage').then((m) => ({ default: m.RegisterPage }))
);
const OverviewPage = lazy(() =>
  import('./pages/OverviewPage').then((m) => ({ default: m.OverviewPage }))
);
const VideosPage = lazy(() => import('./pages/VideosPage').then((m) => ({ default: m.VideosPage })));
const VideoDetailPage = lazy(() =>
  import('./pages/VideoDetailPage').then((m) => ({ default: m.VideoDetailPage }))
);
const CommentExplorerPage = lazy(() =>
  import('./pages/CommentExplorerPage').then((m) => ({ default: m.CommentExplorerPage }))
);
const AddVideosPage = lazy(() =>
  import('./pages/AddVideosPage').then((m) => ({ default: m.AddVideosPage }))
);
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage }))
);
const ComparePage = lazy(() =>
  import('./pages/ComparePage').then((m) => ({ default: m.ComparePage }))
);
const HistoryPage = lazy(() =>
  import('./pages/HistoryPage').then((m) => ({ default: m.HistoryPage }))
);
const ReportsPage = lazy(() =>
  import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage }))
);
const TryModelPage = lazy(() =>
  import('./pages/TryModelPage').then((m) => ({ default: m.TryModelPage }))
);
const ModelHealthPage = lazy(() =>
  import('./pages/ModelHealthPage').then((m) => ({ default: m.ModelHealthPage }))
);
const SettingsPage = lazy(() =>
  import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const AdminPage = lazy(() => import('./pages/AdminPage').then((m) => ({ default: m.AdminPage })));
const NotFoundPage = lazy(() =>
  import('./pages/SystemPages').then((m) => ({ default: m.NotFoundPage }))
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function RouteLoadingFallback() {
  return (
    <div className="space-y-4 p-4" role="status" aria-busy="true" aria-label="Loading page">
      <SkeletonBlock className="h-8 w-48" />
      <SkeletonBlock className="h-64 w-full rounded-2xl" />
    </div>
  );
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <HashRouter>
        <SessionBootstrap>
          <Suspense fallback={<RouteLoadingFallback />}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />

              <Route
                element={
                  <RequireAuth>
                    <AppLayout />
                  </RequireAuth>
                }
              >
                <Route path="/" element={<OverviewPage />} />
                <Route path="/overview" element={<Navigate to="/" replace />} />
                <Route path="/videos" element={<VideosPage />} />
                <Route path="/videos/:id" element={<VideoDetailPage />} />
                <Route path="/videos/:id/comments" element={<CommentExplorerPage />} />
                <Route path="/add" element={<AddVideosPage />} />
                <Route path="/analytics" element={<AnalyticsPage />} />
                <Route path="/compare" element={<ComparePage />} />
                <Route path="/history" element={<HistoryPage />} />
                <Route path="/reports" element={<ReportsPage />} />
                <Route path="/try" element={<TryModelPage />} />
                <Route path="/model" element={<ModelHealthPage />} />
                <Route path="/settings" element={<SettingsPage />} />
                <Route
                  path="/admin/*"
                  element={
                    <RequireAdmin>
                      <AdminPage />
                    </RequireAdmin>
                  }
                />
                <Route path="*" element={<NotFoundPage />} />
              </Route>
            </Routes>
          </Suspense>
        </SessionBootstrap>
      </HashRouter>
    </QueryClientProvider>
  );
}
