/**
 * Pure scope helpers (no React), so services can import them. The hook and provider live in contentScope.jsx.
 * A SCOPE is a campaign id (what every service took before worlds) or `{ kind: 'world', id }`.
 */

export const worldScope = (id) => ({ kind: 'world', id: Number(id) });

export const isWorldScope = (scope) => typeof scope === 'object' && scope !== null && scope.kind === 'world';

/** API path segment, relative to /api/gm: `worlds/5` or `campaigns/3`. */
export const scopeApiPath = (scope) => (isWorldScope(scope) ? `worlds/${scope.id}` : `campaigns/${scope}`);

/** App route prefix for links between the world-content pages: `/worlds/5` or `/campaigns/3`. */
export const scopeBasePath = (scope) => `/${scopeApiPath(scope)}`;

/** Where a new NPC goes, as the create body expects it. */
export const scopeNpcBody = (scope) => (
  isWorldScope(scope) ? { world_id: scope.id } : { campaign_id: Number(scope) }
);

/** A stable string for localStorage keys that used to be keyed by the campaign id. */
export const scopeKey = (scope) => (isWorldScope(scope) ? `world-${scope.id}` : String(scope));
