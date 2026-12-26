import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight, Compass, Globe, Hammer, Inbox, LogOut, Plus, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import campaignService from '../campaignService';
import worldService from '../worldService';
import { useAuth } from '../../auth/AuthContext';
import { useCampaign } from '../CampaignContext';
import PendingInvitations from '../components/PendingInvitations';
import TypeNameToConfirmDialog, { describeCounts } from '@/shared/components/TypeNameToConfirmDialog';
import { rulesEnabled } from '../campaignFeatures';

/**
 * The entry page: the user's worlds, each with the campaigns they can enter. Any user can start a world (they become
 * its GM) and add campaigns to it; players see the worlds they play in with only their own campaigns.
 * World content (NPCs, locations, calendar, timeline) is shared by every campaign in a world.
 */

const EDITIONS = [{ value: '5e', label: '5e (2014)' }, { value: '5.5e', label: '5.5e (2024)' }];
const EMPTY_FORM = { name: '', description: '', edition: '5e' };

/** Name + description form, used for both a new world and a new campaign. Module scope: never declare in-render.
 * `withEdition` adds the campaign's edition (5e / 5.5e) — it was missing, so every new campaign was 5e. */
function NameDescriptionDialog({
  open, onOpenChange, title, description, nameLabel, namePlaceholder, submitLabel, onSubmit, withEdition = false,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (open) setForm(EMPTY_FORM); }, [open]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    const data = { name: form.name.trim(), description: form.description.trim() || null };
    if (withEdition) data.edition = form.edition;
    await onSubmit(data);
    setSaving(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nd-name">{nameLabel}</Label>
            <Input
              id="nd-name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder={namePlaceholder}
              required
              autoFocus
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="nd-description">Description</Label>
            <Textarea
              id="nd-description"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              rows={4}
            />
          </div>
          {withEdition && (
            <div className="space-y-2">
              <Label>Edition</Label>
              <div className="flex gap-2" role="group" aria-label="Edition">
                {EDITIONS.map((ed) => (
                  <Button
                    key={ed.value}
                    type="button"
                    size="sm"
                    variant={form.edition === ed.value ? 'default' : 'outline'}
                    aria-pressed={form.edition === ed.value}
                    onClick={() => setForm({ ...form, edition: ed.value })}
                  >
                    {ed.label}
                  </Button>
                ))}
              </div>
            </div>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={saving || !form.name.trim()}>{submitLabel}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CampaignCard({ campaign, onEnter }) {
  return (
    <Card className="flex flex-col">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-lg">
          {campaign.name}
          {campaign.status === 'ended' && <Badge variant="outline">Ended</Badge>}
        </CardTitle>
        <CardDescription>{campaign.description || 'No description provided'}</CardDescription>
      </CardHeader>
      <CardFooter className="mt-auto">
        <Button onClick={() => onEnter(campaign)} className="w-full">
          Enter Campaign <ChevronRight className="ml-1 h-4 w-4" />
        </Button>
      </CardFooter>
    </Card>
  );
}

/** Delete a world: its counts load when it opens; while it still has campaigns it only says so (each campaign is
 * deleted first, from its own Campaign Settings). Module scope: never declare in-render. */
function DeleteWorldDialog({ world, onClose, onDeleted }) {
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!world) return;
    setPreview(null);
    setError('');
    worldService.getDeletePreview(world.id).then((result) => {
      if (result.success) setPreview(result.data);
      else setError(result.error);
    });
  }, [world]);

  const handleConfirm = async (typedName) => {
    const result = await worldService.deleteWorld(world.id, typedName);
    if (result.success) onDeleted();
    return result;
  };

  const campaigns = preview?.campaigns ?? 0;
  const blockedReason = error || (campaigns > 0
    ? `This world still has ${campaigns} ${campaigns === 1 ? 'campaign' : 'campaigns'}. Delete each campaign first (Campaign Settings › Delete campaign), then delete the world.`
    : null);

  return (
    <TypeNameToConfirmDialog
      open={world !== null}
      onOpenChange={(open) => { if (!open) onClose(); }}
      title="Delete world"
      kind="world"
      name={world?.name}
      loading={!preview && !error}
      blockedReason={blockedReason}
      consequences={preview ? [
        ...describeCounts([
          [preview.npcs, 'NPC', 'NPCs'],
          [preview.organizations, 'organization', 'organizations'],
          [preview.locations, 'location', 'locations'],
          [preview.maps, 'map', 'maps'],
          [preview.timeline_events, 'timeline event', 'timeline events'],
        ]),
        'its calendar and everything shared from it',
      ] : []}
      onConfirm={handleConfirm}
    />
  );
}

function WorldSection({ world, isGm, onEnter, onAddCampaign, onBuild, onDelete }) {
  return (
    <section aria-label={world.name} className="space-y-4 rounded-lg border border-border bg-card/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="flex items-center gap-2 text-xl font-semibold text-foreground">
            <Globe className="h-5 w-5 text-primary" /> {world.name}
            {isGm && <Badge variant="secondary">Your world</Badge>}
          </h2>
          {world.description && <p className="text-sm text-muted-foreground">{world.description}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          {/* The world's own pages (/worlds/:worldId/...) — no campaign needed. The GM builds it; a player explores
              it (T7: a player sees the world, and their campaigns only decide what they may see of it). */}
          {isGm ? (
            <>
              <Button size="sm" onClick={() => onBuild(world)}>
                <Hammer className="mr-1 h-4 w-4" /> Build World
              </Button>
              <Button variant="outline" size="sm" onClick={() => onAddCampaign(world)}>
                <Plus className="mr-1 h-4 w-4" /> Add Campaign
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-destructive hover:text-destructive"
                data-testid={`delete-world-${world.id}`}
                onClick={() => onDelete(world)}
              >
                <Trash2 className="mr-1 h-4 w-4" /> Delete World
              </Button>
            </>
          ) : (
            <Button size="sm" onClick={() => onBuild(world)}>
              <Compass className="mr-1 h-4 w-4" /> Explore World
            </Button>
          )}
        </div>
      </div>
      {world.campaigns.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No campaigns in this world yet. Build the world first and add campaigns when your players are ready.
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {world.campaigns.map((c) => <CampaignCard key={c.id} campaign={c} onEnter={onEnter} />)}
        </div>
      )}
    </section>
  );
}

const CampaignSelection = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const { enterCampaign } = useCampaign();
  const [worlds, setWorlds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [creatingWorld, setCreatingWorld] = useState(false);
  const [campaignWorld, setCampaignWorld] = useState(null); // the world a new campaign goes into
  const [deletingWorld, setDeletingWorld] = useState(null);

  const loadWorlds = useCallback(async () => {
    setLoading(true);
    const result = await worldService.getWorlds();
    if (result.success) setWorlds(result.data);
    else setError(result.error);
    setLoading(false);
  }, []);

  useEffect(() => { loadWorlds(); }, [loadWorlds]);

  const handleCreateWorld = async (data) => {
    const result = await worldService.createWorld(data);
    if (result.success) {
      setCreatingWorld(false);
      loadWorlds();
    } else {
      setError(result.error);
    }
  };

  const handleCreateCampaign = async (data) => {
    const result = await campaignService.createCampaign({ ...data, world_id: campaignWorld.id });
    if (result.success) {
      setCampaignWorld(null);
      loadWorlds();
    } else {
      setError(result.error);
    }
  };

  const handleEnterCampaign = (campaign) => {
    const userRole = campaign.created_by === user?.id ? 'gm' : 'player';
    enterCampaign({ ...campaign, userRole });
    navigate(`/campaigns/${campaign.id}/dashboard`);
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-muted-foreground">Loading your worlds...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <h1 className="text-3xl font-bold text-foreground">Your Worlds</h1>
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground">{user?.username}</span>
            {/* The site admin (is_admin — not a GM role) reaches the feedback inbox from here (feedback T3). */}
            {user?.is_admin && (
              <Button variant="outline" size="sm" onClick={() => navigate('/admin/feedback')}>
                <Inbox className="mr-1 h-4 w-4" /> Admin
              </Button>
            )}
            <Button variant="outline" size="sm" onClick={handleLogout}>
              <LogOut className="mr-1 h-4 w-4" /> Logout
            </Button>
          </div>
        </header>

        {error && (
          <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {user && (
          <Button onClick={() => setCreatingWorld(true)}>
            <Plus className="mr-1 h-4 w-4" /> Create New World
          </Button>
        )}

        {/* Invites wait here until the player accepts (consent step) */}
        <PendingInvitations onAccepted={() => loadWorlds()} />

        {worlds.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-10 text-center">
            <Globe className="mx-auto mb-3 h-12 w-12 text-muted-foreground" />
            <h2 className="text-xl font-semibold text-foreground">No Worlds Yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Create your first world to begin, or wait to be invited to a campaign by a Game Master.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {worlds.map((w) => (
              <WorldSection
                key={w.id}
                world={w}
                isGm={w.created_by === user?.id}
                onEnter={handleEnterCampaign}
                onAddCampaign={setCampaignWorld}
                onBuild={(world) => navigate(`/worlds/${world.id}/locations`)}
                onDelete={setDeletingWorld}
              />
            ))}
          </div>
        )}
      </div>

      <NameDescriptionDialog
        open={creatingWorld}
        onOpenChange={setCreatingWorld}
        title="Create New World"
        description="A world holds the shared places, people and history. Add campaigns to it for each group of players."
        nameLabel="World Name"
        namePlaceholder="Yaara"
        submitLabel="Create World"
        onSubmit={handleCreateWorld}
      />
      <NameDescriptionDialog
        open={campaignWorld !== null}
        onOpenChange={(open) => { if (!open) setCampaignWorld(null); }}
        title={campaignWorld ? `New Campaign in ${campaignWorld.name}` : 'New Campaign'}
        description="A campaign is one group of players with its own table rules."
        nameLabel="Campaign Name"
        namePlaceholder="The Lost Mines of Phandelver"
        submitLabel="Create Campaign"
        withEdition={rulesEnabled()}
        onSubmit={handleCreateCampaign}
      />
      <DeleteWorldDialog
        world={deletingWorld}
        onClose={() => setDeletingWorld(null)}
        onDeleted={() => { setDeletingWorld(null); loadWorlds(); }}
      />
    </div>
  );
};

export default CampaignSelection;
