import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import MainLayout from '../../shared/components/layout/MainLayout';
import locationService from '../locationService';
import { LocationPanel } from './LocationDetail';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import {
  MapPin, Plus, Eye, EyeOff, ChevronRight, ChevronDown,
  Map, Users, Search, GitBranch, List, Layers, HelpCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useContentScope, scopeBasePath } from '@/shared/contentScope';

// ── Tree builder ─────────────────────────────────────────────────────────────

// One tree per root; a location already placed under an earlier root is not repeated.
function buildHierarchyForest(roots, locMap, locs) {
  const rendered = new Set();

  function buildNode(loc) {
    rendered.add(loc.id);
    const byParent = locs.filter(l => l.parent_location_id === loc.id);
    const parentSet = new Set(byParent.map(l => l.id));
    const byPin = loc.pin_child_ids
      .map(id => locMap[id])
      .filter(l => l && !parentSet.has(l.id));
    const all = [
      ...byParent.map(l => ({ loc: l, isFromPin: false })),
      ...byPin.map(l => ({ loc: l, isFromPin: true })),
    ].sort((a, b) => a.loc.name.localeCompare(b.loc.name));
    const children = [];
    for (const { loc: child, isFromPin } of all) {
      if (!rendered.has(child.id)) {
        children.push({ ...buildNode(child), isFromPin });
      }
    }
    return { loc, children };
  }

  const trees = [];
  for (const root of roots) if (!rendered.has(root.id)) trees.push(buildNode(root));
  return trees;
}

// ── SharedMarker ─────────────────────────────────────────────────────────────

// Read-only (GM): whether this location is shared with anyone. Sharing itself is on the location's Sharing tab.
function SharedMarker({ loc, className = 'w-3.5 h-3.5' }) {
  return (
    <span
      className="text-muted-foreground ml-1"
      title={loc.is_shared ? 'Shared with players' : 'Not shared with anyone'}
      data-testid={`location-shared-${loc.id}`}
    >
      {loc.is_shared ? <Eye className={cn(className, 'text-primary')} /> : <EyeOff className={className} />}
    </span>
  );
}

// ── LocationTreeNode ─────────────────────────────────────────────────────────

function LocationTreeNode({ node, depth, navigate, scope, isGm, asPlayer, pageId }) {
  const [expanded, setExpanded] = useState(true);
  const { loc, children } = node;

  return (
    <div className={cn(depth > 0 && 'border-l border-border ml-4 pl-3')}>
      <div
        className={cn('flex items-center gap-1.5 py-1.5 px-2 rounded-md group',
          loc.id === pageId ? 'cursor-default' : 'hover:bg-muted cursor-pointer')}
        // The location whose page is shown above the tree has nowhere else to go
        onClick={() => { if (loc.id !== pageId) navigate(`${scopeBasePath(scope)}/locations/${loc.id}`); }}
      >
        {children.length > 0 ? (
          <button
            onClick={(e) => { e.stopPropagation(); setExpanded(v => !v); }}
            className="shrink-0 text-muted-foreground hover:text-foreground"
          >
            {expanded
              ? <ChevronDown className="w-4 h-4" />
              : <ChevronRight className="w-4 h-4" />}
          </button>
        ) : (
          <span className="w-4 shrink-0" />
        )}
        <span className="font-medium text-sm flex-1 min-w-0 truncate">{loc.name}</span>
        <div className="flex items-center gap-1.5 shrink-0">
          {loc.location_type && (
            <Badge variant="secondary" className="text-xs">{loc.location_type}</Badge>
          )}
          {loc.status && (
            <Badge variant="outline" className="text-xs">{loc.status}</Badge>
          )}
          {!asPlayer && <SharedMarker loc={loc} />}
        </div>
      </div>
      {expanded && children.length > 0 && (
        <div>
          {children.map(child => (
            <LocationTreeNode
              key={child.loc.id}
              node={child}
              depth={depth + 1}
              navigate={navigate}
              scope={scope}
              isGm={isGm}
              asPlayer={asPlayer}
              pageId={pageId}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ── LocationCard (flat/grid view) ────────────────────────────────────────────

function LocationCard({ loc, navigate, scope, isGm, asPlayer }) {
  return (
    <Card
      className="cursor-pointer hover:shadow-md transition-shadow"
      onClick={() => navigate(`${scopeBasePath(scope)}/locations/${loc.id}`)}
    >
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between gap-2">
          <CardTitle className="text-base leading-tight">{loc.name}</CardTitle>
          {!asPlayer && <SharedMarker loc={loc} className="w-4 h-4" />}
        </div>
        <div className="flex gap-2 flex-wrap">
          {loc.location_type && <Badge variant="secondary" className="text-xs">{loc.location_type}</Badge>}
          {loc.status && <Badge variant="outline" className="text-xs">{loc.status}</Badge>}
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {loc.description && (
          <p className="text-sm text-muted-foreground line-clamp-2 mb-3">{loc.description}</p>
        )}
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1"><Map className="w-3 h-3" /> Maps</span>
          <ChevronRight className="w-4 h-4" />
        </div>
      </CardContent>
    </Card>
  );
}

// ── Collapsible Section Header ───────────────────────────────────────────────

function SectionHeader({ icon: Icon, title, count, open, onToggle }) {
  return (
    <button
      className="flex items-center gap-2 w-full text-left mb-3"
      onClick={onToggle}
    >
      <Icon className="w-4 h-4 text-muted-foreground" />
      <span className="font-semibold text-sm">{title}</span>
      {count !== undefined && (
        <Badge variant="secondary" className="text-xs ml-1">{count}</Badge>
      )}
      {open
        ? <ChevronDown className="w-4 h-4 ml-auto text-muted-foreground" />
        : <ChevronRight className="w-4 h-4 ml-auto text-muted-foreground" />}
    </button>
  );
}

// ── Main ─────────────────────────────────────────────────────────────────────

export default function LocationList() {
  const navigate = useNavigate();
  const { scope, isWorld, isGm, name: scopeName } = useContentScope();
  const [locations, setLocations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playerView, setPlayerView] = useState(false);
  const [viewMode, setViewMode] = useState('hierarchy'); // 'hierarchy' | 'alphabetical'
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [creating, setCreating] = useState(false);
  const [unsortedOpen, setUnsortedOpen] = useState(true);
  const [unknownOpen, setUnknownOpen] = useState(true);
  const [form, setForm] = useState({
    name: '',
    description: '',
    gm_notes: '',
    location_type: '',
    status: '',
  });

  useEffect(() => {
    if (!scope) { navigate('/campaigns'); return; }
    loadLocations(scope);
  }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadLocations = async (scope) => {
    setLoading(true);
    setError('');
    try {
      setLocations(await locationService.getLocations(scope));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load locations');
    } finally {
      setLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setCreating(true);
    try {
      await locationService.createLocation(scope, form);
      setShowCreate(false);
      setForm({ name: '', description: '', gm_notes: '', location_type: '', status: '' });
      await loadLocations(scope);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create location');
    } finally {
      setCreating(false);
    }
  };

  // What a PLAYER sees: a real player always, or the GM previewing with Player View (T3 — real players used to get
  // the GM-shaped page because these checks read only the GM's local preview toggle).
  const asPlayer = !isGm || playerView;

  // ── Derived data ────────────────────────────────────────────────────────────

  const displayLocs = useMemo(() => {
    // A real player only receives what is shared with them; the GM's preview hides what is shared with no one.
    const base = asPlayer && isGm ? locations.filter(l => l.is_shared) : locations;
    if (!searchQuery.trim()) return base;
    const q = searchQuery.toLowerCase();
    return base.filter(l =>
      l.name.toLowerCase().includes(q) ||
      (l.description || '').toLowerCase().includes(q) ||
      (l.location_type || '').toLowerCase().includes(q)
    );
  }, [locations, asPlayer, searchQuery]);

  const locMap = useMemo(
    () => Object.fromEntries(displayLocs.map(l => [l.id, l])),
    [displayLocs]
  );

  // Where the hierarchy starts. The GM's is the world's top-level location. A player's is the uppermost place they
  // can see (Robert, 2026-12-08: a party may know its town long before the world map) — every shown location whose
  // parent they cannot see and that no shown location pins.
  const roots = useMemo(() => {
    const top = displayLocs.find(l => l.is_top_level);
    if (top) return [top];
    if (!asPlayer) return [];
    const pinned = new Set(displayLocs.flatMap(l => l.pin_child_ids));
    return displayLocs
      .filter(l => !l.is_unknown && !locMap[l.parent_location_id] && !pinned.has(l.id))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [displayLocs, locMap, asPlayer]);

  const trees = useMemo(() => buildHierarchyForest(roots, locMap, displayLocs), [roots, locMap, displayLocs]);

  // A single root's page is shown above the tree (it is the start of the hierarchy)
  const pageLoc = roots.length === 1 ? roots[0] : null;

  const allPinChildIds = useMemo(
    () => new Set(displayLocs.flatMap(l => l.pin_child_ids)),
    [displayLocs]
  );

  const unsortedLocs = useMemo(
    () => displayLocs.filter(l =>
      !l.is_top_level &&
      !l.is_unknown &&
      l.parent_location_id === null &&
      !allPinChildIds.has(l.id)
    ),
    [displayLocs, allPinChildIds]
  );

  const unknownLocs = useMemo(
    () => displayLocs.filter(l => l.is_unknown),
    [displayLocs]
  );

  const toggleProps = { scope, isGm, asPlayer };

  // ── Loading ─────────────────────────────────────────────────────────────────

  if (loading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-64">
          <div className="text-muted-foreground">Loading locations...</div>
        </div>
      </MainLayout>
    );
  }

  // ── Render ──────────────────────────────────────────────────────────────────

  const isSearching = searchQuery.trim().length > 0;
  const showHierarchy = !isSearching && (asPlayer ? viewMode === 'hierarchy' : true);

  return (
    <MainLayout>
      <div className="p-6 max-w-5xl mx-auto">

        {/* Header */}
        <div className="flex items-center justify-between mb-5">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <Map className="w-6 h-6" />
              Locations
            </h1>
            <p className="text-muted-foreground text-sm mt-1">
              {scopeName} — {!isGm ? 'the places your party knows about' : asPlayer ? 'showing player view' : 'manage locations and maps'}
            </p>
          </div>
          <div className="flex gap-2">
            {isGm && (
              <Button
                variant={playerView ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPlayerView(v => !v)}
                title="Preview what players see"
              >
                <Users className="w-4 h-4 mr-2" />
                Player View
              </Button>
            )}
            {!asPlayer && (
              <Button onClick={() => setShowCreate(true)}>
                <Plus className="w-4 h-4 mr-2" />
                New Location
              </Button>
            )}
          </div>
        </div>

        {/* Player view banner — the GM's preview only; a real player just sees their page */}
        {isGm && playerView && (
          <div className="mb-4 p-3 bg-muted rounded-md text-sm flex items-center gap-2">
            <Users className="w-4 h-4 shrink-0" />
            Previewing as player — only locations shared with someone are shown.
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm">{error}</div>
        )}

        {/* Search + view-mode toggle */}
        <div className="flex items-center gap-2 mb-5">
          <div className="relative flex-1">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
            <Input
              className="pl-8"
              placeholder="Search locations…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          {/* Only show view-mode toggle in player view (or asPlayer preview) */}
          {asPlayer && (
            <div className="flex rounded-md border overflow-hidden shrink-0">
              <button
                className={cn('px-3 py-1.5 text-sm flex items-center gap-1.5', viewMode === 'hierarchy' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
                onClick={() => setViewMode('hierarchy')}
              >
                <GitBranch className="w-3.5 h-3.5" /> Hierarchy
              </button>
              <button
                className={cn('px-3 py-1.5 text-sm flex items-center gap-1.5 border-l', viewMode === 'alphabetical' ? 'bg-primary text-primary-foreground' : 'hover:bg-muted')}
                onClick={() => setViewMode('alphabetical')}
              >
                <List className="w-3.5 h-3.5" /> A–Z
              </button>
            </div>
          )}
        </div>

        {/* Empty state */}
        {displayLocs.length === 0 && (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <MapPin className="w-12 h-12 text-muted-foreground mb-4" />
            <h2 className="text-lg font-medium mb-1">
              {isSearching ? 'No matching locations' : asPlayer ? 'No Visible Locations' : 'No Locations Yet'}
            </h2>
            <p className="text-muted-foreground text-sm mb-4">
              {isSearching
                ? 'Try a different search term.'
                : asPlayer
                ? 'No locations have been shared with you yet.'
                : 'Add your first location to start building your world.'}
            </p>
            {!asPlayer && !isSearching && (
              <Button onClick={() => setShowCreate(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Create First Location
              </Button>
            )}
          </div>
        )}

        {/* ── Search results ── flat grid */}
        {isSearching && displayLocs.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {displayLocs.map(loc => (
              <LocationCard key={loc.id} loc={loc} navigate={navigate} {...toggleProps} />
            ))}
          </div>
        )}

        {/* ── Alphabetical view (player only, no search) */}
        {!isSearching && asPlayer && viewMode === 'alphabetical' && displayLocs.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {[...displayLocs].sort((a, b) => a.name.localeCompare(b.name)).map(loc => (
              <LocationCard key={loc.id} loc={loc} navigate={navigate} {...toggleProps} />
            ))}
          </div>
        )}

        {/* ── Hierarchy view ── */}
        {showHierarchy && displayLocs.length > 0 && (
          <div className="space-y-6">

            {/* Hierarchy tree */}
            <div>
              <SectionHeader
                icon={GitBranch}
                title="World Hierarchy"
                open={true}
                onToggle={() => {}}
              />

              {/* The start of the hierarchy's own page lives here (the top-level location has no other address) */}
              {pageLoc && (
                <div className="mb-6 rounded-lg border bg-card/40 p-4">
                  <LocationPanel
                    key={pageLoc.id}
                    locationId={pageLoc.id}
                    embedded
                    playerView={playerView}
                    onChanged={() => loadLocations(scope)}
                  />
                </div>
              )}

              {/* Tree */}
              {trees.length > 0 ? (
                <div className="border rounded-md p-3 bg-card space-y-1">
                  {trees.map(t => (
                    <LocationTreeNode
                      key={t.loc.id}
                      node={t}
                      depth={0}
                      navigate={navigate}
                      pageId={pageLoc?.id}
                      {...toggleProps}
                    />
                  ))}
                </div>
              ) : (
                <div className="border rounded-md p-6 text-center text-muted-foreground text-sm">
                  <GitBranch className="w-8 h-8 mx-auto mb-2 opacity-40" />
                  {!asPlayer
                    ? 'No top-level location set. Open a location\'s Info tab and mark it as "Top Level" to start building the hierarchy.'
                    : 'No hierarchy configured yet.'}
                </div>
              )}
            </div>

            {/* Unsorted — GM only, not player view */}
            {!asPlayer && unsortedLocs.length > 0 && (
              <div>
                <SectionHeader
                  icon={Layers}
                  title="Unsorted"
                  count={unsortedLocs.length}
                  open={unsortedOpen}
                  onToggle={() => setUnsortedOpen(v => !v)}
                />
                {unsortedOpen && (
                  <div className="space-y-1 border rounded-md p-3 bg-card">
                    <p className="text-xs text-muted-foreground mb-3 px-2">
                      These locations haven't been placed in the hierarchy yet. Open each one's Info tab to set a parent or mark it as Unknown.
                    </p>
                    {unsortedLocs.sort((a, b) => a.name.localeCompare(b.name)).map(loc => (
                      <div
                        key={loc.id}
                        className="flex items-center gap-1.5 py-1.5 px-2 rounded-md hover:bg-muted cursor-pointer"
                        onClick={() => navigate(`${scopeBasePath(scope)}/locations/${loc.id}`)}
                      >
                        <span className="w-4 shrink-0" />
                        <span className="text-sm flex-1 min-w-0 truncate">{loc.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {loc.location_type && <Badge variant="secondary" className="text-xs">{loc.location_type}</Badge>}
                          {!asPlayer && <SharedMarker loc={loc} />}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Unknown Locations */}
            {unknownLocs.length > 0 && (
              <div>
                <SectionHeader
                  icon={HelpCircle}
                  title="Unknown Locations"
                  count={unknownLocs.length}
                  open={unknownOpen}
                  onToggle={() => setUnknownOpen(v => !v)}
                />
                {unknownOpen && (
                  <div className="space-y-1 border rounded-md p-3 bg-card">
                    {!asPlayer && (
                      <p className="text-xs text-muted-foreground mb-3 px-2">
                        Players can see these locations but don't know where they fit geographically.
                      </p>
                    )}
                    {unknownLocs.sort((a, b) => a.name.localeCompare(b.name)).map(loc => (
                      <div
                        key={loc.id}
                        className="flex items-center gap-1.5 py-1.5 px-2 rounded-md hover:bg-muted cursor-pointer"
                        onClick={() => navigate(`${scopeBasePath(scope)}/locations/${loc.id}`)}
                      >
                        <span className="w-4 shrink-0" />
                        <span className="text-sm flex-1 min-w-0 truncate">{loc.name}</span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {loc.location_type && <Badge variant="secondary" className="text-xs">{loc.location_type}</Badge>}
                          {!asPlayer && <SharedMarker loc={loc} />}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Create Location Dialog */}
        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>New Location</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="loc-name">Name *</Label>
                <Input
                  id="loc-name"
                  placeholder="e.g. Neverwinter, The Underdark"
                  value={form.name}
                  onChange={(e) => setForm(f => ({ ...f, name: e.target.value }))}
                  autoFocus
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="loc-type">Type</Label>
                  <Input
                    id="loc-type"
                    placeholder="e.g. City, Dungeon, Region"
                    value={form.location_type}
                    onChange={(e) => setForm(f => ({ ...f, location_type: e.target.value }))}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="loc-status">Status</Label>
                  <Input
                    id="loc-status"
                    placeholder="e.g. Active, Ruined, Hidden"
                    value={form.status}
                    onChange={(e) => setForm(f => ({ ...f, status: e.target.value }))}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loc-desc">Description</Label>
                <Textarea
                  id="loc-desc"
                  placeholder="What players see about this location…"
                  rows={3}
                  value={form.description}
                  onChange={(e) => setForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="loc-notes">GM Notes</Label>
                <Textarea
                  id="loc-notes"
                  placeholder="Private notes only you can see…"
                  rows={2}
                  value={form.gm_notes}
                  onChange={(e) => setForm(f => ({ ...f, gm_notes: e.target.value }))}
                />
              </div>
              <p className="text-xs text-muted-foreground" data-testid="create-starts-unshared">
                New locations start unshared. Share one from its Sharing tab.
              </p>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || !form.name.trim()}>
                {creating ? 'Creating…' : 'Create Location'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      </div>
    </MainLayout>
  );
}
