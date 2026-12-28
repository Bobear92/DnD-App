import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Landmark, Loader2, Pencil, Trash2, Users } from 'lucide-react';
import MainLayout from '@/shared/components/layout/MainLayout';
import { useContentScope } from '@/shared/contentScope';
import anchorService from '@/shared/anchorService';
import EditableImage from '@/shared/components/EditableImage';
import LinkedContentBlock from '@/shared/components/LinkedContentBlock';
import RevealControl from '@/shared/components/RevealControl';
import { asPlayersSee } from '@/shared/playerPreview';
import RevisionHistory from '@/shared/components/RevisionHistory';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import organizationService, { mapEmblemUrl } from '../organizationService';
import { BELIEFS_KEYS, FIELD_LABELS, STATUSES } from '../organizationData';
import { StatusBadge, TypeAndStatusFields } from '../OrganizationFields';
import MembershipBlock from '../MembershipBlock';
import { useCampaign } from '@/campaigns/CampaignContext';
import { campaignFeatures } from '@/campaigns/campaignFeatures';

const FORM_KEYS = Object.keys(FIELD_LABELS);
const PLACEHOLDERS = {
  summary: 'Who they are, in a sentence or two',
  description: 'History, structure, reputation…',
  goals: 'What they want',
  beliefs: 'What they hold to be true',
  methods: 'How they go about it',
  gm_notes: 'Only you ever see this',
};

// What is linked to the organization, a tab each (backend gm/worlds/anchors.py, the "organization" row).
const LINK_TABS = [
  { key: 'locations', label: 'Locations', contentType: 'location', linkPlaceholder: 'e.g. Headquarters' },
  { key: 'timeline', label: 'Timeline', contentType: 'timeline_event', linkPlaceholder: 'e.g. Founded here' },
];

const toForm = (org) => Object.fromEntries(FORM_KEYS.map(k => [k, org[k] ?? '']));

function TextField({ field, value, onChange, rows = 4 }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={`org-${field}`}>{FIELD_LABELS[field]}</Label>
      <Textarea id={`org-${field}`} rows={rows} value={value} placeholder={PLACEHOLDERS[field]}
        onChange={e => onChange(field, e.target.value)} />
    </div>
  );
}

function ReadField({ field, value }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground mb-0.5">{FIELD_LABELS[field]}</p>
      <p className="text-sm whitespace-pre-wrap">{value}</p>
    </div>
  );
}

/**
 * One organization, in short topic tabs. The GM edits in place; a player reads the sections shared with them, and one
 * the GM gave "Can edit" gets an Edit button that opens the same fields, limited to the server's `editable_fields`.
 */
export default function OrganizationDetail() {
  const navigate = useNavigate();
  const { organizationId } = useParams();
  const { scope, isGm, isWorld, basePath } = useContentScope();
  const { campaign } = useCampaign() || {};

  const [loadedOrg, setOrg] = useState(null);
  const [members, setMembers] = useState([]);
  const [locations, setLocations] = useState([]);
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [deleteError, setDeleteError] = useState('');
  const [playerView, setPlayerView] = useState(false);
  // Player View cuts the organization to what is shared with someone, as the server does for a player.
  const org = playerView ? asPlayersSee(loadedOrg) : loadedOrg;
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('details');

  const show = (loaded) => { setOrg(loaded); setForm(toForm(loaded)); };

  const load = useCallback(async () => {
    setError('');
    try {
      const [loaded, loadedMembers, loadedLocations, loadedEvents] = await Promise.all([
        organizationService.getOrganization(scope, organizationId),
        organizationService.getMembers(scope, organizationId),
        ...LINK_TABS.map(t => anchorService.list('organization', organizationId, t.contentType)),
      ]);
      show(loaded);
      setMembers(loadedMembers);
      setLocations(loadedLocations);
      setEvents(loadedEvents);
    } catch (err) {
      setOrg(null);
      setError(err.response?.data?.detail || 'Failed to load the organization');
    } finally {
      setLoading(false);
    }
  }, [scope, organizationId]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  if (loading || !org) {
    return (
      <MainLayout>
        <div className="p-6">
          <Button variant="ghost" size="sm" className="mb-4" onClick={() => navigate(`${basePath}/organizations`)}>
            <ArrowLeft className="w-4 h-4 mr-1" /> Organizations
          </Button>
          {loading
            ? <p className="text-muted-foreground flex items-center gap-2"><Loader2 className="w-4 h-4 animate-spin" /> Loading…</p>
            : <div role="alert" className="p-4 bg-destructive/10 text-destructive rounded-md">{error}</div>}
        </div>
      </MainLayout>
    );
  }

  const manage = isGm && !playerView;
  const editMode = manage || (!isGm && editing && org.can_edit);
  // What this reader may change: the GM everything; a player exactly what the server lists.
  const mayEdit = (key) => isGm || (org.editable_fields ?? []).includes(key);
  const shows = (section) => (org.revealed_sections ?? []).includes(section);
  const original = toForm(loadedOrg);
  const dirty = FORM_KEYS.filter(k => form[k] !== original[k]);

  // Type and status read in the header, so on their own they do not make a Details tab.
  const hasDetails = shows('details') && (org.image_path || org.summary || org.description);
  const hasBeliefs = shows('beliefs') && BELIEFS_KEYS.some(k => org[k]);
  // A reader who gets no member sees no tab: the same whether there are none or all are hidden from them.
  const charactersShown = campaignFeatures(isWorld ? null : campaign).characters;
  const hasMembers = members.some(m => !(playerView && m.is_secret) && (charactersShown || m.person.type !== 'character'));
  // The GM and a "Can edit" player add places and events here, outside the save bar, as on an NPC's page.
  const manageLinks = manage || (!isGm && org.can_edit);
  const links = { locations: [locations, setLocations], timeline: [events, setEvents] };
  const tabs = [
    { key: 'details', label: 'Details', show: editMode ? mayEdit('name') : hasDetails },
    { key: 'beliefs', label: 'Goals & Beliefs', show: editMode ? mayEdit('goals') : hasBeliefs },
    { key: 'members', label: 'Members', show: manage || hasMembers },
    ...LINK_TABS.map(t => ({ ...t, show: manageLinks || links[t.key][0].length > 0 })),
    { key: 'notes', label: 'GM Notes', show: manage },
    { key: 'sharing', label: 'Sharing', show: manage },
    { key: 'history', label: 'History', show: manage || (!isGm && org.can_edit) },
  ].filter(t => t.show);
  // A tab that goes away under the reader (Player View on, Edit off) falls back to the first one left.
  const activeTab = tabs.some(t => t.key === tab) ? tab : tabs[0]?.key;
  const canChangeEmblem = Boolean(editMode && mayEdit('image_path'));

  const setField = (key, value) => setForm(f => ({ ...f, [key]: value }));
  const reset = () => { setForm(original); setSaveError(''); };

  const handleDelete = async () => {
    if (!window.confirm(`Delete "${org.name}"? Its history stays readable by the GM.`)) return;
    setDeleteError('');
    try {
      await organizationService.deleteOrganization(scope, org.id);
      navigate(`${basePath}/organizations`);
    } catch (err) {
      setDeleteError(err.response?.data?.detail || 'Failed to delete the organization');
    }
  };

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      // Only what changed; an emptied field is stored as null.
      show(await organizationService.updateOrganization(
        scope, org.id, Object.fromEntries(dirty.map(k => [k, form[k] === '' ? null : form[k]]))));
    } catch (err) {
      const detail = err.response?.data?.detail;
      setSaveError(typeof detail === 'string' ? detail : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <MainLayout>
      <div className="p-6 max-w-4xl mx-auto">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
          <div className="flex flex-col items-start gap-1 min-w-0 sm:flex-row sm:items-center sm:gap-3">
            <Button variant="ghost" size="sm" onClick={() => navigate(`${basePath}/organizations`)}>
              <ArrowLeft className="w-4 h-4 mr-1" /> Organizations
            </Button>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold break-words">{org.name}</h1>
                <StatusBadge status={org.status} />
              </div>
              {org.org_type && <p className="text-sm text-muted-foreground mt-0.5">{org.org_type}</p>}
            </div>
          </div>
          {isGm && (
            <Button variant={playerView ? 'default' : 'outline'} size="sm" onClick={() => setPlayerView(v => !v)}>
              <Users className="w-4 h-4 mr-2" /> {playerView ? 'Exit Player View' : 'Player View'}
            </Button>
          )}
          {!isGm && org.can_edit && (
            <Button variant={editing ? 'default' : 'outline'} size="sm" onClick={() => { setEditing(v => !v); reset(); }}>
              <Pencil className="w-4 h-4 mr-2" /> {editing ? 'Done editing' : 'Edit'}
            </Button>
          )}
          {/* The player who made it, until someone else has changed it. The GM deletes from the list. */}
          {!isGm && org.can_delete && (
            <Button variant="outline" size="sm" onClick={handleDelete}>
              <Trash2 className="w-4 h-4 mr-2" /> Delete
            </Button>
          )}
        </div>

        {deleteError && <p role="alert" className="mb-4 text-sm text-destructive">{deleteError}</p>}

        {playerView && (
          <div className="mb-4 p-3 bg-muted rounded-md text-sm">
            Previewing as player — only what is shared with someone is shown.
            {loadedOrg.is_shared === false && ' This organization is not shared, so no player can open this page.'}
          </div>
        )}

        {tabs.length === 0 && (
          <p className="text-sm text-muted-foreground" data-testid="organization-nothing-known">
            Nothing more is known about this organization yet.
          </p>
        )}

        {tabs.length > 0 && (
          <Tabs value={activeTab} onValueChange={setTab}>
            <TabsList className="mb-4 h-auto flex-wrap justify-start">
              {tabs.map(t => <TabsTrigger key={t.key} value={t.key}>{t.label}</TabsTrigger>)}
            </TabsList>

            <TabsContent value="details">
              <Card>
                <CardContent className="pt-6 flex flex-col sm:flex-row gap-6">
                  {(org.image_path || canChangeEmblem) && (
                    <EditableImage src={mapEmblemUrl(org.image_path)} name={org.name} noun="emblem" icon={Landmark}
                      fit="contain" className="w-40 h-40" testId="organization-emblem" canChange={canChangeEmblem}
                      onUpload={async file => setOrg(await organizationService.uploadEmblem(scope, org.id, file))}
                      onRemove={async () => setOrg(await organizationService.deleteEmblem(scope, org.id))} />
                  )}
                  <div className="flex-1 min-w-0 space-y-4">
                    {editMode ? (
                      <>
                        <div className="space-y-1.5">
                          <Label htmlFor="org-name">Name</Label>
                          <Input id="org-name" maxLength={200} value={form.name}
                            onChange={e => setField('name', e.target.value)} />
                        </div>
                        {mayEdit('org_type') && (
                          <>
                            <TypeAndStatusFields idPrefix="org" orgType={form.org_type} status={form.status}
                              onChange={setField} />
                            <TextField field="summary" rows={2} value={form.summary} onChange={setField} />
                            <TextField field="description" rows={8} value={form.description} onChange={setField} />
                          </>
                        )}
                      </>
                    ) : (
                      <>
                        <ReadField field="summary" value={org.summary} />
                        <ReadField field="description" value={org.description} />
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="beliefs">
              <Card>
                <CardContent className="pt-6 space-y-4">
                  {BELIEFS_KEYS.map(k => (editMode
                    ? <TextField key={k} field={k} value={form[k]} onChange={setField} />
                    : <ReadField key={k} field={k} value={org[k]} />))}
                </CardContent>
              </Card>
            </TabsContent>

            <TabsContent value="members">
              {/* Saves by itself, outside the page's save bar. Only the GM manages members, never a "Can edit" player. */}
              <MembershipBlock side="organization" organizationId={org.id} worldId={org.world_id} rows={members}
                onChange={setMembers} canManage={manage} preview={playerView} />
            </TabsContent>

            {LINK_TABS.map(t => (
              <TabsContent key={t.key} value={t.key}>
                <LinkedContentBlock anchorType="organization" anchorId={org.id} contentType={t.contentType}
                  canManage={manageLinks} linkPlaceholder={t.linkPlaceholder} onLinksChange={links[t.key][1]} />
              </TabsContent>
            ))}

            {manage && (
              <TabsContent value="notes">
                <Card>
                  <CardContent className="pt-6">
                    <TextField field="gm_notes" rows={10} value={form.gm_notes} onChange={setField} />
                  </CardContent>
                </Card>
              </TabsContent>
            )}

            {manage && (
              <TabsContent value="sharing">
                <RevealControl worldId={org.world_id} contentType="organization" contentId={org.id}
                  label="this organization" 
                  onSharedChange={(shared, sections) => setOrg(o => ({ ...o, is_shared: shared, shared_sections: sections }))} />
              </TabsContent>
            )}

            <TabsContent value="history">
              {/* Remounted after a save, so a version saved while this tab is open is listed. */}
              <RevisionHistory key={org.updated_at} worldId={org.world_id} contentType="organization" contentId={org.id}
                isGm={isGm} fieldLabels={FIELD_LABELS} onRestored={load}
                formatField={(key, value) => (key === 'status' ? STATUSES[value] : undefined)} />
            </TabsContent>
          </Tabs>
        )}

        {/* One save bar for every tab, so a change made on another tab is never forgotten. */}
        {editMode && dirty.length > 0 && (
          <div className="sticky bottom-0 mt-4 p-3 bg-card border border-border rounded-md flex flex-wrap items-center gap-2"
            data-testid="organization-save-bar">
            <Button size="sm" onClick={handleSave} disabled={saving || !form.name.trim()}>{saving ? 'Saving…' : 'Save'}</Button>
            <Button size="sm" variant="outline" onClick={reset} disabled={saving}>Reset</Button>
            <span className="text-sm text-muted-foreground">Unsaved: {dirty.map(k => FIELD_LABELS[k]).join(', ')}</span>
            {saveError && <span role="alert" className="text-sm text-destructive">{saveError}</span>}
          </div>
        )}
      </div>
    </MainLayout>
  );
}
