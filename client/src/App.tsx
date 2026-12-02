import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import { useStore } from './store';
import { Shell, OrbitMark } from './components/Shell';
import { Join } from './screens/Join';
import { Connect } from './screens/Connect';
import { Admin } from './screens/Admin';
import { Feed } from './screens/Feed';
import { PostDetail } from './screens/PostDetail';
import { Messages } from './screens/Messages';
import { Profile } from './screens/Profile';

function BootSplash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-ink-950">
      <div className="flex flex-col items-center gap-4">
        <div className="animate-pulse">
          <OrbitMark size={54} />
        </div>
        <span className="font-display text-[15px] font-semibold tracking-tight text-[#6f6f81]">orbit</span>
      </div>
    </div>
  );
}

function StudentLayout() {
  const { snap } = useStore();
  if (!snap?.me) return <Join />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export default function App() {
  const { booting, backend } = useStore();
  const location = useLocation();
  if (booting) return <BootSplash />;

  const isAdminRoute = location.pathname === '/admin';
  if (!backend && !isAdminRoute) return <Connect />;

  return (
    <Routes>
      <Route path="/admin" element={<Admin />} />
      <Route element={<StudentLayout />}>
        <Route path="/" element={<Feed />} />
        <Route path="/p/:id" element={<PostDetail />} />
        <Route path="/u/:username" element={<Profile />} />
        <Route path="/dm" element={<Messages />} />
        <Route path="/dm/:username" element={<Messages />} />
        <Route path="/me" element={<Profile self />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
