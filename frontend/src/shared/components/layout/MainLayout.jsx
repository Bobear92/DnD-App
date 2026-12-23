import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { useAuth } from '../../../auth/AuthContext';
import { useCampaign } from '../../../campaigns/CampaignContext';
import campaignService from '../../../campaigns/campaignService';

const MainLayout = ({ children }) => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { campaign, enterCampaign } = useCampaign();

  // Heal stale context. The stored campaign can be out of date in two ways:
  //  - userRole: computed from created_by, which campaigns saved before the
  //    schema fix lack;
  //  - campaign_mode: the GM can switch world-building mode at any time, and a
  //    player's localStorage copy would otherwise keep the old feature set.
  // So the campaign is re-fetched on mount and the context updated if either differs.
  useEffect(() => {
    if (!user || !campaign) return;

    const heal = async () => {
      const result = await campaignService.getCampaignById(campaign.id);
      const fresh = result?.success ? result.data : null;

      const createdBy = campaign.created_by ?? fresh?.created_by;
      if (createdBy === undefined) return;

      const correctRole = createdBy === user.id ? 'gm' : 'player';
      const mode = fresh?.campaign_mode ?? campaign.campaign_mode;
      if (
        campaign.created_by === undefined ||
        campaign.userRole !== correctRole ||
        mode !== campaign.campaign_mode
      ) {
        enterCampaign({ ...campaign, created_by: createdBy, userRole: correctRole, campaign_mode: mode });
      }
    };

    heal();
  }, [user?.id, campaign?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => {
    try { return JSON.parse(localStorage.getItem('sidebarCollapsed')) || false; } catch { return false; }
  });

  const toggleSidebar = () => {
    setSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebarCollapsed', JSON.stringify(next));
      return next;
    });
  };

  // Below md the sidebar is a slide-out drawer, opened from the header's menu button and closed when a link is tapped.
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  return (
    // h-dvh, not h-screen: iPhone Safari's address bar covers the bottom of a 100vh page.
    <div className="flex h-dvh bg-background overflow-hidden">
      <div className="hidden md:flex" data-testid="desktop-sidebar">
        <Sidebar collapsed={sidebarCollapsed} toggleSidebar={toggleSidebar} />
      </div>
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent side="left" className="w-64 max-w-[85vw] p-0 md:hidden">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SheetDescription className="sr-only">Pages of this campaign or world</SheetDescription>
          <Sidebar variant="drawer" onNavigate={() => setDrawerOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="flex flex-col flex-1 min-w-0 overflow-hidden">
        <Header onLogout={handleLogout} onOpenMenu={() => setDrawerOpen(true)} />
        {/* pb-16: room to scroll the last row clear of the floating Feedback button (fixed bottom-right), which
            otherwise sat on top of a page's final Next / Save button on a phone. */}
        <main className="flex-1 overflow-auto pb-16" data-testid="main-scroll">
          {children}
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
