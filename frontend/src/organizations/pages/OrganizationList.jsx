import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Landmark, Loader2, Plus, Search, Trash2, Users } from 'lucide-react';
import MainLayout from '@/shared/components/layout/MainLayout';
import { useContentScope } from '@/shared/contentScope';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import organizationService, { mapEmblemUrl } from '../organizationService';
import { StatusBadge, TypeAndStatusFields } from '../OrganizationFields';
import { asPlayersSee } from '@/shared/playerPreview';

const EMPTY_FORM = { name: '', org_type: '', status: 'active', summary: '' };

/** Every organization of the world this reader may see: councils, resistances, guilds, cults. */
export default function OrganizationList() {
  const navigate = useNavigate();
  const { scope, isGm, name: scopeName, basePath } = useContentScope();

  const [organizations, setOrganizations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playerView, setPlayerView] = useState(false);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError('');
    organizationService.getOrganizations(scope)
      .then(list => { if (live) setOrganizations(list); })
      .catch(err => { if (live) setError(err.response?.data?.detail || 'Failed to load organizations'); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [scope]);

  const manage = isGm && !playerView;
  const query = search.trim().toLowerCase();
  const displayed = useMemo(() => organizations
    .filter(o => !playerView || o.is_shared)
    .map(o => (playerView ? asPlayersSee(o) : o))
    .filter(o => !query || [o.name, o.org_type, o.summary].some(v => (v || '').toLowerCase().includes(query))),
  [organizations, playerView, query]);

  const openCreate = () => { setForm(EMPTY_FORM); setCreateError(''); setShowCreate(true); };

  const handleCreate = async () => {
    if (!form.name.trim()) return;
    setCreating(true);
    setCreateError('');
    try {
      const created = await organizationService.createOrganization(scope, {
        name: form.name.trim(), org_type: form.org_type.trim() || null, status: form.status || null,
        summary: form.summary.trim() || null,
      });
      navigate(`${basePath}/organizations/${created.id}`);
    } catch (err) {
      setCreateError(err.response?.data?.detail || 'Failed to create the organization');
      setCreating(false);
    }
  };

  const handleDelete = async (org, e) => {
    e.stopPropagation();
    if (!window.confirm(`Delete "${org.name}"? This cannot be undone.`)) return;
    setDeletingId(org.id);
    setError('');
    try {
      await organizationService.deleteOrganization(scope, org.id);
      setOrganizations(prev => prev.filter(o => o.id !== org.id));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete the organization');
    } finally {
      setDeletingId(null);
    }
  };

  const emptyTitle = query ? 'No matching organizations' : 'No organizations yet';
  const emptyText = query ? 'Try a different search.'
    : manage ? 'Write up a council, a guild, a resistance or a cult.'
      : 'None have been shared with players yet.';

  return (
    <MainLayout>
      <div className="p-6 max-w-6xl mx-auto">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
          <div>
            <h1 className="text-2xl font-bold flex items-center gap-2"><Landmark className="w-6 h-6" /> Organizations</h1>
            <p className="text-muted-foreground text-sm mt-1">{scopeName}</p>
          </div>
          {isGm && (
            <div className="flex gap-2">
              <Button variant={playerView ? 'default' : 'outline'} size="sm" onClick={() => setPlayerView(v => !v)}>
                <Users className="w-4 h-4 mr-2" /> {playerView ? 'Exit Player View' : 'Player View'}
              </Button>
              {manage && <Button size="sm" onClick={openCreate}><Plus className="w-4 h-4 mr-2" /> New Organization</Button>}
            </div>
          )}
        </div>

        {playerView && (
          <div className="mb-4 p-3 bg-muted rounded-md text-sm">
            Previewing as player: only organizations shared with someone are shown. Who sees which parts is set on each one.
          </div>
        )}
        {error && <div role="alert" className="mb-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm">{error}</div>}

        <div className="relative mb-5">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground pointer-events-none" />
          <Input className="pl-8" placeholder="Search name, type or summary…" aria-label="Search organizations"
            value={search} onChange={e => setSearch(e.target.value)} />
        </div>

        {loading && <p className="text-muted-foreground text-center py-16">Loading organizations…</p>}

        {!loading && !error && displayed.length === 0 && (
          <div className="flex flex-col items-center justify-center h-64 text-center">
            <Landmark className="w-12 h-12 text-muted-foreground mb-4" />
            <h2 className="text-lg font-medium mb-1">{emptyTitle}</h2>
            <p className="text-muted-foreground text-sm">{emptyText}</p>
          </div>
        )}

        {!loading && displayed.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {displayed.map(org => {
              const emblem = mapEmblemUrl(org.image_path);
              return (
                <Card key={org.id} className="cursor-pointer hover:shadow-md transition-shadow overflow-hidden"
                  onClick={() => navigate(`${basePath}/organizations/${org.id}`)}>
                  <div className="relative h-36 bg-muted flex items-center justify-center">
                    {emblem
                      ? <img src={emblem} alt={`${org.name} emblem`} className="w-full h-full object-contain" />
                      : <Landmark className="w-14 h-14 text-muted-foreground/30" />}
                    {manage && (
                      <div className="absolute top-2 right-2 flex gap-1">
                        {/* Read-only marker: sharing is set on the organization's page */}
                        <span className="p-1 rounded bg-black/50 text-white" data-testid={`organization-shared-${org.id}`}
                          title={org.is_shared ? 'Shared with players' : 'Not shared with anyone'}>
                          {org.is_shared ? <Eye className="w-3.5 h-3.5 text-green-400" /> : <EyeOff className="w-3.5 h-3.5" />}
                        </span>
                        <button type="button" onClick={e => handleDelete(org, e)} disabled={deletingId === org.id}
                          aria-label={`Delete ${org.name}`} title="Delete organization"
                          className="p-1 rounded bg-black/50 text-white hover:bg-red-600/80 transition-colors disabled:opacity-50">
                          {deletingId === org.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        </button>
                      </div>
                    )}
                    <div className="absolute bottom-2 left-2"><StatusBadge status={org.status} /></div>
                  </div>
                  <CardContent className="p-3">
                    <p className="font-semibold text-sm leading-tight truncate">{org.name}</p>
                    {org.org_type && <p className="text-xs text-muted-foreground mt-0.5 truncate">{org.org_type}</p>}
                    {org.summary && <p className="text-xs text-muted-foreground mt-2 line-clamp-2">{org.summary}</p>}
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}

        <Dialog open={showCreate} onOpenChange={setShowCreate}>
          <DialogContent className="sm:max-w-lg">
            <DialogHeader><DialogTitle>New Organization</DialogTitle></DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="org-new-name">Name *</Label>
                <Input id="org-new-name" autoFocus maxLength={200} placeholder="e.g. The Ashen Hand" value={form.name}
                  onChange={e => setForm(f => ({ ...f, name: e.target.value }))} />
              </div>
              <TypeAndStatusFields idPrefix="org-new" orgType={form.org_type} status={form.status}
                onChange={(key, value) => setForm(f => ({ ...f, [key]: value }))} />
              <div className="space-y-1.5">
                <Label htmlFor="org-new-summary">Summary</Label>
                <Textarea id="org-new-summary" rows={2} placeholder="Who they are, in a sentence or two"
                  value={form.summary} onChange={e => setForm(f => ({ ...f, summary: e.target.value }))} />
              </div>
              {createError && <p role="alert" className="text-sm text-destructive">{createError}</p>}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowCreate(false)}>Cancel</Button>
              <Button onClick={handleCreate} disabled={creating || !form.name.trim()}>
                {creating ? 'Creating…' : 'Create Organization'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>
    </MainLayout>
  );
}
