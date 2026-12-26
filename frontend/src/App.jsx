import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './auth/AuthContext';
import { CampaignProvider } from './campaigns/CampaignContext';
import ProtectedRoute from './shared/components/ProtectedRoute';
import AdminRoute from './shared/components/AdminRoute';
import ErrorBoundary from './shared/components/ErrorBoundary';
import Login from './auth/pages/Login';
import ForgotPassword from './auth/pages/ForgotPassword';
import ResetPassword from './auth/pages/ResetPassword';
import CampaignSelection from './campaigns/pages/CampaignSelection';
import Dashboard from './dashboard/Dashboard';
import LocationList from './locations/pages/LocationList';
import LocationDetail from './locations/pages/LocationDetail';
import NPCList from './npcs/pages/NPCList';
import NPCDetail from './npcs/pages/NPCDetail';
import OrganizationList from './organizations/pages/OrganizationList';
import OrganizationDetail from './organizations/pages/OrganizationDetail';
import CampaignSettings from './settings/pages/CampaignSettings';
import TimelinePage from './timeline/pages/TimelinePage';
import SessionList from './sessions/pages/SessionList';
import SessionDetail from './sessions/pages/SessionDetail';
import CampaignMembers from './campaigns/pages/CampaignMembers';
import CampaignSettingsPage from './campaigns/pages/CampaignSettingsPage';
import MainLayout from './shared/components/layout/MainLayout';
import worldPage from './shared/worldPage';
import rulesRoutes from '#rules-routes';
import FeedbackButton from './feedback/FeedbackButton';
import FeedbackAdminPage from './admin/FeedbackAdminPage';

function App() {
  return (
    <Router>
      <AuthProvider>
        <CampaignProvider>
          <ErrorBoundary>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/campaigns" element={<ProtectedRoute><CampaignSelection /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            {/* Characters, encounters and the encyclopedia. A build with VITE_RULES_ENABLED=false gets
                rulesRoutes.off.jsx here instead (vite.config.js), so no rules code or text ships. */}
            {rulesRoutes}
            <Route path="/campaigns/:campaignId/locations" element={<ProtectedRoute><LocationList /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/locations/:locationId" element={<ProtectedRoute><LocationDetail /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/npcs" element={<ProtectedRoute><NPCList /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/npcs/:npcId" element={<ProtectedRoute><NPCDetail /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/organizations" element={<ProtectedRoute><OrganizationList /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/organizations/:organizationId" element={<ProtectedRoute><OrganizationDetail /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/campaign-time" element={<ProtectedRoute><MainLayout><CampaignSettings /></MainLayout></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/timeline" element={<ProtectedRoute><MainLayout><TimelinePage /></MainLayout></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/sessions" element={<ProtectedRoute><SessionList /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/sessions/:sessionId" element={<ProtectedRoute><SessionDetail /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/members" element={<ProtectedRoute><CampaignMembers /></ProtectedRoute>} />
            <Route path="/campaigns/:campaignId/settings" element={<ProtectedRoute><CampaignSettingsPage /></ProtectedRoute>} />
            <Route path="/worlds/:worldId/npcs" element={worldPage(<NPCList />)} />
            <Route path="/worlds/:worldId/npcs/:npcId" element={worldPage(<NPCDetail />)} />
            <Route path="/worlds/:worldId/organizations" element={worldPage(<OrganizationList />)} />
            <Route path="/worlds/:worldId/organizations/:organizationId" element={worldPage(<OrganizationDetail />)} />
            <Route path="/worlds/:worldId/locations" element={worldPage(<LocationList />)} />
            <Route path="/worlds/:worldId/locations/:locationId" element={worldPage(<LocationDetail />)} />
            <Route path="/worlds/:worldId/timeline" element={worldPage(<MainLayout><TimelinePage /></MainLayout>)} />
            <Route path="/worlds/:worldId/campaign-time" element={worldPage(<MainLayout><CampaignSettings /></MainLayout>)} />
            <Route path="/admin/feedback" element={<AdminRoute><FeedbackAdminPage /></AdminRoute>} />
            <Route path="/" element={<Navigate to="/campaigns" replace />} />
          </Routes>
          </ErrorBoundary>
          {/* Mounted once for every page, outside the boundary so a crashed page can still be reported (feedback T2). */}
          <FeedbackButton />
        </CampaignProvider>
      </AuthProvider>
    </Router>
  );
}

export default App;
