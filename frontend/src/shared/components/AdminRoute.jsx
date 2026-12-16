import { Navigate } from 'react-router-dom';
import { useAuth } from '../../auth/AuthContext';

/**
 * Admin-only pages (`is_admin`, the site owner — never a GM: any user can be a GM). Logged out → /login; logged in but
 * not admin → back to /campaigns. The page's API calls are `require_admin` on the server regardless; this only keeps a
 * non-admin from landing on a page that can show nothing.
 */
export default function AdminRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return null;
  if (!user) return <Navigate to="/login" replace />;
  if (!user.is_admin) return <Navigate to="/campaigns" replace />;
  return children;
}
