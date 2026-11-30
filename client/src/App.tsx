import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { useStore } from './store';
import { Shell, OrbitMark } from './components/Shell';
import { Join } from './screens/Join';
import { Connect } from './screens/Connect';
import { Feed } from './screens/Feed';
import { PostDetail } from './screens/PostDetail';
import { Messages } from './screens/Messages';
import { Profile } from './screens/Profile';
import { Teacher } from './screens/Teacher';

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
  if (snap?.role === 'teacher') return <Navigate to="/teacher" replace />;
  if (!snap?.me) return <Join />;
  return (
    <Shell>
      <Outlet />
    </Shell>
  );
}

export default function App() {
  const { booting, backend } = useStore();
  if (booting) return <BootSplash />;
  if (!backend) return <Connect />;

  return (
    <Routes>
      <Route path="/teacher" element={<Teacher />} />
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
