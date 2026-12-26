// Stands in for rulesRoutes.jsx in a build with VITE_RULES_ENABLED=false (see vite.config.js). An old link or a typed
// address to a rules page goes somewhere real instead of a blank screen. Import nothing from characters/, encounters/
// or encyclopedia/ here: leaving them unimported is what keeps the rules out of the bundle.
import { Navigate, Route, useParams } from 'react-router-dom';

function ToDashboard() {
  const { campaignId } = useParams();
  return <Navigate to={`/campaigns/${campaignId}/dashboard`} replace />;
}

function ToWorld() {
  const { worldId } = useParams();
  return <Navigate to={`/worlds/${worldId}/locations`} replace />;
}

const rulesRoutes = (
  <>
    <Route path="/campaigns/:campaignId/characters/*" element={<ToDashboard />} />
    <Route path="/campaigns/:campaignId/encounters/*" element={<ToDashboard />} />
    <Route path="/campaigns/:campaignId/encyclopedia/*" element={<ToDashboard />} />
    <Route path="/worlds/:worldId/characters/*" element={<ToWorld />} />
    <Route path="/worlds/:worldId/campaigns/*" element={<ToWorld />} />
  </>
);

export default rulesRoutes;
