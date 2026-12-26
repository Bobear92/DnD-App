import { NavLink, useParams } from 'react-router-dom';
import { useCampaign } from '../../../campaigns/CampaignContext';
import { cn } from '@/lib/utils';
import { campaignFeatures } from '../../../campaigns/campaignFeatures';
import { useContentScope } from '@/shared/contentScope';
import {
  LayoutDashboard, Users, Drama, Map, Clock, BookOpen, Menu, ChevronLeft, GitBranch, Settings, Library, Swords, Landmark,
} from 'lucide-react';

// variant 'drawer' is the phone drawer MainLayout puts in a Sheet; onNavigate runs when one of its links is tapped.
const Sidebar = ({ collapsed: collapsedProp, toggleSidebar, variant = 'desktop', onNavigate }) => {
  const { campaignId } = useParams();
  const { campaign } = useCampaign();

  // On a world's own pages (/worlds/:worldId/...) only the world tools exist; isGm comes from the world there.
  const { isWorld, isGm, name, basePath } = useContentScope();

  const gmNavItems = [
    { path: `/campaigns/${campaignId}/settings`, icon: Settings, label: 'Campaign Settings' },
    { path: `/campaigns/${campaignId}/dashboard`, icon: LayoutDashboard, label: 'Dashboard' },
    { path: `/campaigns/${campaignId}/characters`, icon: Users, label: 'Characters', feature: 'characters' },
    // GM-only by design — the encounters API 403s players on reads as well as writes.
    { path: `/campaigns/${campaignId}/encounters`, icon: Swords, label: 'Encounters', feature: 'encounters' },
    { path: `/campaigns/${campaignId}/npcs`, icon: Drama, label: 'NPCs' },
    { path: `/campaigns/${campaignId}/organizations`, icon: Landmark, label: 'Organizations' },
    { path: `/campaigns/${campaignId}/locations`, icon: Map, label: 'Locations' },
    { path: `/campaigns/${campaignId}/timeline`, icon: GitBranch, label: 'Timeline' },
    { path: `/campaigns/${campaignId}/campaign-time`, icon: Clock, label: 'Calendar' },
    { path: `/campaigns/${campaignId}/sessions`, icon: BookOpen, label: 'Session Notes' },
    { path: `/campaigns/${campaignId}/encyclopedia`, icon: Library, label: 'Encyclopedia', feature: 'encyclopedia' },
  ];

  const playerNavItems = [
    { path: `/campaigns/${campaignId}/characters`, icon: Users, label: 'My Characters', feature: 'characters' },
    { path: `/campaigns/${campaignId}/npcs`, icon: Drama, label: 'NPCs' },
    { path: `/campaigns/${campaignId}/organizations`, icon: Landmark, label: 'Organizations' },
    { path: `/campaigns/${campaignId}/locations`, icon: Map, label: 'Locations' },
    { path: `/campaigns/${campaignId}/timeline`, icon: GitBranch, label: 'Timeline' },
    { path: `/campaigns/${campaignId}/sessions`, icon: BookOpen, label: 'Session Notes' },
    { path: `/campaigns/${campaignId}/encyclopedia`, icon: Library, label: 'Encyclopedia', feature: 'encyclopedia' },
  ];

  // The world as everyone sees it (T7): what shows on each page is what the user's grants allow, through any of
  // their campaigns or to them directly. Characters lists every campaign's characters they may read.
  const worldNavItems = [
    { path: `${basePath}/characters`, icon: Users, label: 'Characters', feature: 'characters' },
    { path: `${basePath}/npcs`, icon: Drama, label: 'NPCs' },
    { path: `${basePath}/organizations`, icon: Landmark, label: 'Organizations' },
    { path: `${basePath}/locations`, icon: Map, label: 'Locations' },
    { path: `${basePath}/timeline`, icon: GitBranch, label: 'Timeline' },
    { path: `${basePath}/campaign-time`, icon: Clock, label: 'Calendar' },
  ];

  // World-building campaigns drop the rules features (see campaignFeatures).
  // A world's pages have no campaign mode, so only a rules-off build turns anything off there.
  const features = campaignFeatures(isWorld ? null : campaign);
  const navItems = (isWorld ? worldNavItems : isGm ? gmNavItems : playerNavItems)
    .filter(item => !item.feature || features[item.feature]);

  // The drawer (phones, below md) is always expanded and has no collapse toggle; its close button is the Sheet's own.
  const isDrawer = variant === 'drawer';
  const collapsed = !isDrawer && collapsedProp;

  return (
    <div className={cn(
      'flex flex-col h-full bg-card border-r border-border transition-all duration-200 shrink-0',
      isDrawer ? 'w-full' : (collapsed ? 'w-14' : 'w-56')
    )}>
      {/* Header */}
      <div className={cn('flex items-center gap-2 h-14 px-3 pointer-coarse:px-2 border-b border-border shrink-0', isDrawer && 'pr-12')}>
        {!isDrawer && (
          <button
            onClick={toggleSidebar}
            className="p-1.5 pointer-coarse:p-2.5 rounded-md hover:bg-muted transition-colors shrink-0"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            <Menu className="w-5 h-5 text-muted-foreground" />
          </button>
        )}
        {!collapsed && (
          <div className="min-w-0">
            <p className="text-sm font-semibold truncate leading-tight">{name || (isWorld ? 'World' : 'Campaign')}</p>
            <p className="text-xs text-muted-foreground">{isGm ? 'Game Master' : 'Player'}</p>
          </div>
        )}
      </div>

      {/* Nav */}
      <nav className="flex-1 p-2 space-y-0.5 overflow-y-auto">
        {navItems.map(({ path, icon: Icon, label }) => (
          <NavLink
            key={path}
            to={path}
            onClick={onNavigate}
            className={({ isActive }) => cn(
              'flex items-center gap-3 px-3 py-2 pointer-coarse:min-h-10 rounded-md text-sm transition-colors',
              isDrawer && 'min-h-10',
              isActive
                ? 'bg-primary text-primary-foreground'
                : 'text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
            title={collapsed ? label : undefined}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      {/* Footer — switch campaign */}
      <div className="p-2 border-t border-border">
        <NavLink
          to="/campaigns"
          onClick={onNavigate}
          className="flex items-center gap-2 px-3 py-2 min-h-10 rounded-md text-xs text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          title={collapsed ? (isWorld ? 'Your Worlds' : 'Switch Campaign') : undefined}
        >
          <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span>{isWorld ? 'Your Worlds' : 'Switch Campaign'}</span>}
        </NavLink>
      </div>
    </div>
  );
};

export default Sidebar;
