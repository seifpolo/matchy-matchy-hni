import { lazy, Suspense } from 'react';
import { Route, Routes, Link } from 'react-router-dom';
import Landing from './pages/Landing';
import Join from './pages/Join';
import Play from './pages/Play';
import Results from './pages/Results';
const AdminLogin = lazy(() => import('./pages/admin/Login'));
const AdminHome = lazy(() => import('./pages/admin/Home'));
const NewGame = lazy(() => import('./pages/admin/NewGame'));
const GameDashboard = lazy(() => import('./pages/admin/GameDashboard'));
const LeaderboardPage = lazy(() => import('./pages/admin/LeaderboardPage'));
const Projector = lazy(() => import('./pages/admin/Projector'));
const Shapes = lazy(() => import('./pages/admin/Shapes'));
const RequireAdmin = lazy(() => import('./pages/admin/AdminShell').then((m) => ({ default: m.RequireAdmin })));
import { Spinner } from './components/ui';

export default function App() {
  return (
    <Suspense fallback={<Spinner />}>
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/join/:code" element={<Join />} />
      <Route path="/play/:code" element={<Play />} />
      <Route path="/results/:code" element={<Results />} />
      <Route path="/admin/login" element={<AdminLogin />} />
      <Route path="/admin" element={<RequireAdmin><AdminHome /></RequireAdmin>} />
      <Route path="/admin/games/new" element={<RequireAdmin><NewGame /></RequireAdmin>} />
      <Route path="/admin/games/:id" element={<RequireAdmin><GameDashboard /></RequireAdmin>} />
      <Route path="/admin/games/:id/leaderboard" element={<RequireAdmin><LeaderboardPage /></RequireAdmin>} />
      <Route path="/admin/games/:id/projector" element={<RequireAdmin><Projector /></RequireAdmin>} />
      <Route path="/admin/shapes" element={<RequireAdmin><Shapes /></RequireAdmin>} />
      <Route path="*" element={
        <main className="grid min-h-dvh place-items-center bg-grape p-6 text-center text-white">
          <div className="space-y-4"><h1 className="text-4xl font-extrabold">This page went looking for its match.</h1><Link className="btn-primary" to="/">Go to the start</Link></div>
        </main>
      } />
    </Routes>
    </Suspense>
  );
}
