import { Navigate, Route, Routes } from 'react-router';
import { Layout } from './components/Layout.jsx';
import { ProtectedRoute, homeForRole, useAuth } from './lib/auth.jsx';
import modules from './modules/index.js';

function AppIndexRedirect() {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  return <Navigate to={homeForRole(user.role)} replace />;
}

export default function App() {
  const nav = modules.flatMap((m) => m.nav || []);
  const allRoutes = modules.flatMap((m) => m.routes || []);
  const publicRoutes = allRoutes.filter((r) => !r.roles);
  const protectedRoutes = allRoutes.filter((r) => Array.isArray(r.roles));

  return (
    <Routes>
      {publicRoutes.map((route) => (
        <Route key={route.path} path={route.path} element={route.element} />
      ))}

      <Route path="/app" element={<AppIndexRedirect />} />

      {protectedRoutes.map((route) => (
        <Route
          key={route.path}
          path={route.path}
          element={
            <ProtectedRoute roles={route.roles}>
              {route.ownLayout ? route.element : <Layout nav={nav}>{route.element}</Layout>}
            </ProtectedRoute>
          }
        />
      ))}

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
