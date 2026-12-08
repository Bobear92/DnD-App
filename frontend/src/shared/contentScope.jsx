import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useAuth } from '@/auth/AuthContext';
import { useCampaign } from '@/campaigns/CampaignContext';
import worldService from '@/campaigns/worldService';
import { worldScope, scopeBasePath } from './contentScopePaths';

/**
 * Where the world-content pages (NPCs, Locations, Timeline, Calendar) are working: inside a campaign
 * (`/campaigns/:campaignId/...`) or directly on a world (`/worlds/:worldId/...`, the GM building it before any
 * campaign exists). One answer for every page and service — docs/systems/worlds-and-visibility.md.
 *
 * A SCOPE is what the services take: a campaign id (exactly what they took before worlds, so every campaign caller and
 * test is unchanged) or `{ kind: 'world', id }`.
 */

export {
  worldScope, isWorldScope, scopeApiPath, scopeBasePath, scopeNpcBody, scopeKey,
} from './contentScopePaths';

const WorldScopeContext = createContext(null);

/** Wraps the /worlds/:worldId/* routes: loads the world once and works out whether the user is its GM. */
export function WorldScopeProvider({ children }) {
  const { worldId } = useParams();
  const { user } = useAuth() || {};
  const [state, setState] = useState({ world: null, error: '' });

  useEffect(() => {
    let live = true;
    setState({ world: null, error: '' });
    worldService.getWorld(worldId).then((result) => {
      if (!live) return;
      setState(result.success ? { world: result.data, error: '' } : { world: null, error: result.error });
    });
    return () => { live = false; };
  }, [worldId]);

  // Children render only once the world is known, so a page never loads its data before isGm is settled.
  if (!state.world && !state.error) {
    return <p className="p-6 text-sm text-muted-foreground">Loading world...</p>;
  }
  if (state.error) {
    return <p role="alert" className="p-6 text-sm text-destructive">{state.error}</p>;
  }
  const value = { ...state, isGm: state.world.created_by === user?.id };
  return <WorldScopeContext.Provider value={value}>{children}</WorldScopeContext.Provider>;
}

/**
 * The current scope for a world-content page.
 * Returns { scope, isWorld, isGm, name, basePath }.
 * Inside a campaign, isGm and name come from CampaignContext exactly as the pages read them before.
 */
export function useContentScope() {
  const { campaignId, worldId } = useParams();
  const { campaign } = useCampaign() || {};
  const worldCtx = useContext(WorldScopeContext);

  // Memoized: a world scope is an object, and pages key effects on it.
  const world = useMemo(() => (worldId ? worldScope(worldId) : null), [worldId]);

  if (world) {
    const scope = world;
    return {
      scope,
      isWorld: true,
      isGm: !!worldCtx?.isGm,
      name: worldCtx?.world?.name || '',
      basePath: scopeBasePath(scope),
    };
  }
  return {
    scope: campaignId,
    isWorld: false,
    isGm: campaign?.userRole === 'gm',
    name: campaign?.name || '',
    basePath: scopeBasePath(campaignId),
    loading: false,
  };
}
