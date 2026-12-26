import ProtectedRoute from './components/ProtectedRoute';
import { WorldScopeProvider } from './contentScope';

// A world's own pages: the same world-tool pages as inside a campaign, scoped to the world (shared/contentScope.jsx).
const worldPage = (page) => <ProtectedRoute><WorldScopeProvider>{page}</WorldScopeProvider></ProtectedRoute>;

export default worldPage;
