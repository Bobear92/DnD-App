import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import MainLayout from '../../shared/components/layout/MainLayout';
import { useCampaign } from '../../campaigns/CampaignContext';
import { campaignFeatures } from '../../campaigns/campaignFeatures';
import npcService, { mapNpcImageUrl } from '../npcService';
import MusicPlayer from '../../shared/components/MusicPlayer';
import locationService from '../../locations/locationService';
import sessionService from '../../sessions/sessionService';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  ArrowLeft, Eye, EyeOff, Upload, Plus, X, Loader2,
  UserCircle, Trash2, MapPin, Music, Heart, BookOpen,
  Users, ExternalLink, Shield, Scroll, Clock, Pencil,
} from 'lucide-react';
import settingsService from '../../settings/settingsService';
import { cn } from '@/lib/utils';
import { useContentScope, scopeBasePath, scopeNpcBody, isWorldScope } from '@/shared/contentScope';
import RevealControl from '@/shared/components/RevealControl';
import RevisionHistory from '@/shared/components/RevisionHistory';
import LinkedContentBlock from '@/shared/components/LinkedContentBlock';
import RichTextEditor from '@/shared/components/RichTextEditor';
import { normalizeRichHtml, toRichHtml } from '@/lib/richText';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

const STATUS_STYLES = {
  alive: 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400',
  dead: 'bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400',
  missing: 'bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400',
  unknown: 'bg-secondary text-secondary-foreground',
};

function StatusBadge({ status }) {
  if (!status) return null;
  return (
    <span className={cn('text-xs px-2 py-0.5 rounded-full font-medium capitalize', STATUS_STYLES[status] || STATUS_STYLES.unknown)}>
      {status}
    </span>
  );
}

function ReadOnlyField({ label, value }) {
  if (!value && value !== 0) return null;
  return (
    <div>
      <p className="text-xs font-medium text-muted-foreground mb-0.5">{label}</p>
      <p className="text-sm whitespace-pre-wrap">{value}</p>
    </div>
  );
}

const toEditForm = (npc) => ({
  name: npc.name || '',
  race: npc.race || '',
  occupation: npc.occupation || '',
  alignment: npc.alignment || '',
  status: npc.status || 'alive',
  age: npc.age || '',
  gender: npc.gender || '',
  height: npc.height || '',
  weight: npc.weight || '',
  appearance: npc.appearance || '',
  voice: npc.voice || '',
  personality_traits: npc.personality_traits || '',
  ideals: npc.ideals || '',
  bonds: npc.bonds || '',
  flaws: npc.flaws || '',
  languages: Array.isArray(npc.languages) ? npc.languages : [],
  summary: npc.summary || '',
  description: npc.description || '',
  // Rich text (the session-notes editor); an older plain-text backstory opens as paragraphs.
  backstory: toRichHtml(npc.backstory),
  gm_notes: npc.gm_notes || '',
  last_known_location_id: npc.last_known_location_id ?? '',
  last_seen_notes: npc.last_seen_notes || '',
  theme_music_url: npc.theme_music_url || '',
  stats: npc.stats ? JSON.stringify(npc.stats, null, 2) : '',
});

function sectionFields(form, keys) {
  return Object.fromEntries(keys.map(k => [k, form[k]]));
}

const CORE_KEYS = ['name', 'race', 'occupation', 'alignment', 'status'];
const PHYSICAL_KEYS = ['age', 'gender', 'height', 'weight', 'appearance'];
const PERSONALITY_KEYS = ['voice', 'personality_traits', 'ideals', 'bonds', 'flaws', 'languages'];
const NARRATIVE_KEYS = ['summary', 'description'];
const BACKSTORY_KEYS = ['backstory'];
const NOTES_KEYS = ['gm_notes'];
const LOCATION_KEYS = ['last_known_location_id', 'last_seen_notes', 'theme_music_url'];

// How History names a field: the same labels this page uses.
const FIELD_LABELS = {
  name: 'Name', race: 'Race', occupation: 'Occupation', alignment: 'Alignment', status: 'Status',
  age: 'Age', gender: 'Gender', height: 'Height', weight: 'Weight', appearance: 'Appearance',
  voice: 'Voice & Mannerisms', personality_traits: 'Personality Traits', ideals: 'Ideals', bonds: 'Bonds',
  flaws: 'Flaws', languages: 'Languages', summary: 'Summary', description: 'Description', backstory: 'Backstory',
  last_known_location_id: 'Last Known Location', last_seen_notes: 'Last Seen Notes', theme_music_url: 'Theme Music',
  stats: 'Combat Stats', gm_notes: 'GM Notes',
};

function isDirty(editForm, npc, keys) {
  return keys.some(k => {
    const a = editForm[k];
    const b = k === 'backstory' ? toRichHtml(npc[k]) : npc[k] ?? (Array.isArray(editForm[k]) ? [] : '');
    if (Array.isArray(a)) return JSON.stringify(a) !== JSON.stringify(b);
    return String(a ?? '') !== String(b ?? '');
  });
}

export default function NPCDetail() {
  const navigate = useNavigate();
  const { npcId } = useParams();
  const { scope, isWorld, isGm, name: scopeName } = useContentScope();
  const { campaign } = useCampaign();
  // The stat block is rules content; world-building campaigns hide it (the data is kept).
  // A world on its own has no table rules, so stats show; inside a campaign its mode decides.
  const showCombatStats = campaignFeatures(isWorld ? null : campaign).npcCombatStats;

  const [npc, setNpc] = useState(null);
  const [allNpcs, setAllNpcs] = useState([]);
  const [allLocations, setAllLocations] = useState([]);
  const [campaignMembers, setCampaignMembers] = useState([]);
  const [relationships, setRelationships] = useState([]);
  const [playerRelationships, setPlayerRelationships] = useState([]);
  const [timelineEvents, setTimelineEvents] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [allEvents, setAllEvents] = useState([]);
  const [calendarEras, setCalendarEras] = useState([]);
  const [calendarMonths, setCalendarMonths] = useState([]);

  // Timeline event link form
  const [showAddEventLink, setShowAddEventLink] = useState(false);
  const [addEventMode, setAddEventMode] = useState('link');
  const [eventLinkSelectedId, setEventLinkSelectedId] = useState('');
  const [eventLinkDesc, setEventLinkDesc] = useState('');
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventEraId, setNewEventEraId] = useState('__none__');
  const [newEventYear, setNewEventYear] = useState('');
  const [newEventMonth, setNewEventMonth] = useState('__none__');
  const [newEventDay, setNewEventDay] = useState('');
  const [newEventVisible, setNewEventVisible] = useState(false);
  const [addingEventLink, setAddingEventLink] = useState(false);
  const [deletingEventId, setDeletingEventId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [playerView, setPlayerView] = useState(false);
  // A player the GM gave edit rights to (their legend) switches the page into its editors with this.
  const [editing, setEditing] = useState(false);

  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Portrait
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef(null);
  const [musicUploading, setMusicUploading] = useState(false);
  const musicInputRef = useRef(null);

  // NPC relationship dialog
  const [showAddRel, setShowAddRel] = useState(false);
  const [relForm, setRelForm] = useState({ related_npc_id: '', relationship_type: '', description: '' });
  const [addingRel, setAddingRel] = useState(false);
  const [deletingRelId, setDeletingRelId] = useState(null);

  // Player relationship dialog
  const [showAddPlayerRel, setShowAddPlayerRel] = useState(false);
  const [playerRelForm, setPlayerRelForm] = useState({ user_id: '', relationship_type: '', description: '' });
  const [addingPlayerRel, setAddingPlayerRel] = useState(false);
  const [deletingPlayerRelId, setDeletingPlayerRelId] = useState(null);

  // Language tag input
  const [langInput, setLangInput] = useState('');

  useEffect(() => {
    if (!scope || !npcId) { navigate('/campaigns'); return; }
    loadAll();
  }, [npcId, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!isGm || !scope) return;
    settingsService.getEvents(scope)
      .then(data => setAllEvents(Array.isArray(data) ? data.map(e => ({ id: e.id, name: e.title })) : []))
      .catch(() => {});
    settingsService.getCalendar(scope)
      .then(cal => { setCalendarEras(cal?.eras || []); setCalendarMonths(cal?.months || []); })
      .catch(() => {});
  }, [isGm, scope]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAll = async () => {
    setLoading(true);
    setError('');
    try {
      const [npcData, npcsData, locsData, relsData, playerRelsData, eventsData, sessionsData] = await Promise.all([
        npcService.getNpc(npcId),
        npcService.getNpcs(scope),
        locationService.getLocations(scope),
        npcService.getRelationships(npcId),
        isGm ? npcService.getPlayerRelationships(npcId) : Promise.resolve([]),
        settingsService.getEventsForNpc(scope, npcId).catch(() => []),
        (isWorldScope(scope) ? Promise.resolve([]) : sessionService.listSessions(scope, { npc_id: npcId })).catch(() => []),
      ]);
      setNpc(npcData);
      setEditForm(toEditForm(npcData));
      setAllNpcs(npcsData.filter(n => n.id !== Number(npcId)));
      setAllLocations(locsData);
      setRelationships(relsData);
      setPlayerRelationships(playerRelsData);
      setTimelineEvents(eventsData);
      setSessions(sessionsData);

      // Player relationships are offered to a campaign's members; a world view has no member list to pick from.
      if (isGm && !isWorld) {
        try {
          const campaignData = await npcService.getCampaignDetails(scope);
          setCampaignMembers(campaignData.members || []);
        } catch {}
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load NPC');
    } finally {
      setLoading(false);
    }
  };

  const setField = (key, value) => setEditForm(f => ({ ...f, [key]: value }));

  const handleSave = async () => {
    setSaving(true);
    setSaveError('');
    try {
      let statsValue = null;
      if (editForm.stats && editForm.stats.trim()) {
        try { statsValue = JSON.parse(editForm.stats); } catch { statsValue = null; }
      }
      let payload = {
        ...editForm,
        last_known_location_id: editForm.last_known_location_id || null,
        stats: statsValue,
      };
      // A player sends only what they may change (the server enforces the same set and refuses anything else).
      // (A file field — the portrait — is in that set but changes only through its upload, so it is not in the form.)
      if (!isGm) payload = Object.fromEntries((npc.editable_fields || []).filter(k => k in payload).map(k => [k, payload[k]]));
      const updated = await npcService.updateNpc(npcId, payload);
      setNpc(updated);
      setEditForm(toEditForm(updated));
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => setEditForm(toEditForm(npc));

  // Portrait handlers
  const handlePortraitFile = async (file) => {
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setUploadError('Image must be under 10 MB.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      const updated = await npcService.uploadImage(npcId, file);
      setNpc(updated);
      setEditForm(f => ({ ...f }));
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleRemovePortrait = async () => {
    setUploading(true);
    setUploadError('');
    try {
      const updated = await npcService.deleteImage(npcId);
      setNpc(updated);
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Failed to remove image.');
    } finally {
      setUploading(false);
    }
  };

  // Theme music handlers
  const handleMusicFile = async (file) => {
    if (!file) return;
    if (file.size > 50 * 1024 * 1024) {
      setUploadError('Audio must be under 50 MB.');
      return;
    }
    setMusicUploading(true);
    setUploadError('');
    try {
      const updated = await npcService.uploadMusic(npcId, file);
      setNpc(updated);
      setEditForm(toEditForm(updated));
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Music upload failed.');
    } finally {
      setMusicUploading(false);
    }
  };

  const handleRemoveMusic = async () => {
    setMusicUploading(true);
    setUploadError('');
    try {
      const updated = await npcService.deleteMusic(npcId);
      setNpc(updated);
      setEditForm(toEditForm(updated));
    } catch (err) {
      setUploadError(err.response?.data?.detail || 'Failed to remove music.');
    } finally {
      setMusicUploading(false);
    }
  };

  const onDrop = useCallback((e) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) handlePortraitFile(file);
  }, [npcId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Language tags
  const addLanguage = () => {
    const lang = langInput.trim();
    if (lang && !editForm.languages.includes(lang)) {
      setField('languages', [...editForm.languages, lang]);
    }
    setLangInput('');
  };
  const removeLanguage = (lang) => setField('languages', editForm.languages.filter(l => l !== lang));

  // NPC relationships
  const handleAddRelationship = async () => {
    if (!relForm.related_npc_id || !relForm.relationship_type.trim()) return;
    setAddingRel(true);
    try {
      const created = await npcService.createRelationship(npcId, {
        npc_b_id: Number(relForm.related_npc_id),
        relationship_type: relForm.relationship_type,
        description: relForm.description,
      });
      setRelationships(prev => [...prev, created]);
      setShowAddRel(false);
      setRelForm({ related_npc_id: '', relationship_type: '', description: '' });
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to add relationship.');
    } finally {
      setAddingRel(false);
    }
  };

  const handleDeleteRelationship = async (relId) => {
    setDeletingRelId(relId);
    try {
      await npcService.deleteRelationship(npcId, relId);
      setRelationships(prev => prev.filter(r => r.id !== relId));
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to delete relationship.');
    } finally {
      setDeletingRelId(null);
    }
  };

  // Player relationships
  const handleAddPlayerRelationship = async () => {
    if (!playerRelForm.user_id || !playerRelForm.relationship_type.trim()) return;
    setAddingPlayerRel(true);
    try {
      const created = await npcService.createPlayerRelationship(npcId, {
        user_id: Number(playerRelForm.user_id),
        ...scopeNpcBody(scope),
        relationship_type: playerRelForm.relationship_type,
        description: playerRelForm.description,
      });
      setPlayerRelationships(prev => [...prev, created]);
      setShowAddPlayerRel(false);
      setPlayerRelForm({ user_id: '', relationship_type: '', description: '' });
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to add player relationship.');
    } finally {
      setAddingPlayerRel(false);
    }
  };

  const handleDeletePlayerRelationship = async (relId) => {
    setDeletingPlayerRelId(relId);
    try {
      await npcService.deletePlayerRelationship(npcId, relId);
      setPlayerRelationships(prev => prev.filter(r => r.id !== relId));
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to delete player relationship.');
    } finally {
      setDeletingPlayerRelId(null);
    }
  };

  const handleLinkEvent = async (eventId, description) => {
    setAddingEventLink(true);
    try {
      await settingsService.addEventNpc(scope, eventId, { npc_id: Number(npcId), description: description || null });
      const updated = await settingsService.getEventsForNpc(scope, npcId).catch(() => []);
      setTimelineEvents(updated);
      setShowAddEventLink(false);
      setEventLinkSelectedId('');
      setEventLinkDesc('');
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to link event.');
    } finally {
      setAddingEventLink(false);
    }
  };

  const handleCreateAndLinkEvent = async () => {
    if (!newEventTitle.trim()) return;
    setAddingEventLink(true);
    try {
      const eventData = {
        title: newEventTitle.trim(),
        description: newEventDesc || null,
        era_id: newEventEraId !== '__none__' ? Number(newEventEraId) : null,
        year: newEventYear !== '' ? Number(String(newEventYear).replace(/,/g, '')) : null,
        month_order: newEventMonth !== '__none__' ? Number(newEventMonth) : null,
        day: newEventDay !== '' ? Number(newEventDay) : null,
        // Events are shared by grants: the box shares the new event (all of it) with this campaign.
        ...(newEventVisible && !isWorld ? { share_with_campaign_id: Number(scope) } : {}),
      };
      const newEvent = await settingsService.createEvent(scope, eventData);
      await settingsService.addEventNpc(scope, newEvent.id, { npc_id: Number(npcId) });
      const updated = await settingsService.getEventsForNpc(scope, npcId).catch(() => []);
      setTimelineEvents(updated);
      setAllEvents(prev => [...prev, { id: newEvent.id, name: newEvent.title }]);
      setShowAddEventLink(false);
      setNewEventTitle(''); setNewEventDesc(''); setNewEventEraId('__none__');
      setNewEventYear(''); setNewEventMonth('__none__'); setNewEventDay(''); setNewEventVisible(false);
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to create event.');
    } finally {
      setAddingEventLink(false);
    }
  };

  const handleUnlinkEvent = async (eventId) => {
    setDeletingEventId(eventId);
    try {
      const links = await settingsService.getEventNpcs(scope, eventId);
      const link = links.find(l => l.npc_id === Number(npcId));
      if (link) await settingsService.removeEventNpc(scope, eventId, link.id);
      setTimelineEvents(prev => prev.filter(e => e.id !== eventId));
    } catch (err) {
      setSaveError(err.response?.data?.detail || 'Failed to unlink event.');
    } finally {
      setDeletingEventId(null);
    }
  };

  const npcMap = Object.fromEntries(allNpcs.map(n => [n.id, n]));
  // also include current npc in lookup
  const fullNpcMap = npc ? { ...npcMap, [npc.id]: npc } : npcMap;

  const getOtherNpcId = (rel) =>
    rel.npc_a_id === Number(npcId) ? rel.npc_b_id : rel.npc_a_id;

  if (loading) {
    return (
      <MainLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="w-5 h-5 animate-spin text-muted-foreground mr-2" />
          <span className="text-muted-foreground">Loading NPC…</span>
        </div>
      </MainLayout>
    );
  }

  if (error && !npc) {
    return (
      <MainLayout>
        <div className="p-6">
          <Button variant="ghost" onClick={() => navigate(`${scopeBasePath(scope)}/npcs`)} className="mb-4">
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to NPCs
          </Button>
          <div className="p-4 bg-destructive/10 text-destructive rounded-md">{error}</div>
        </div>
      </MainLayout>
    );
  }

  const imgUrl = mapNpcImageUrl(npc?.image_path);
  // A player edits only with edit rights from the GM, and only once they press Edit.
  const viewOnly = playerView || !(isGm || (editing && npc?.can_edit));
  // Which fields this reader may change: the GM all of them; a player exactly the server's `editable_fields`
  // (their shared sections + the name; never gm_notes, stats or music).
  const canEditField = (key) => isGm || (npc?.editable_fields ?? []).includes(key);
  const editsAny = (keys) => keys.some(canEditField);
  // The portrait: the GM, or a player editing their legend with its Appearance shared (the server's require_upload).
  const canChangePortrait = !viewOnly && canEditField('image_path');
  // Which sections this reader may see: the GM gets all of them; a player only what was shared
  // (gm/worlds/visibility.py — the backend also blanks the rest, this keeps whole cards from rendering empty).
  const revealed = new Set(npc?.revealed_sections ?? []);
  const shows = (section) => revealed.has(section);
  // Its own tab: the GM's always (to write it); a reader's once there is something shared to read.
  const showBackstoryTab = viewOnly ? shows('backstory') && Boolean(npc?.backstory) : canEditField('backstory');

  // Per-section save/reset controls — rendered as a function call, not a component,
  // so React doesn't treat it as a new component type on every render.
  const renderSectionActions = (keys) => {
    if (viewOnly || !isDirty(editForm, npc, keys)) return null;
    return (
      <div className="flex gap-2 mt-4">
        <Button size="sm" onClick={handleSave} disabled={saving}>
          {saving ? <><Loader2 className="w-3.5 h-3.5 animate-spin mr-1.5" />Saving…</> : 'Save'}
        </Button>
        <Button size="sm" variant="outline" onClick={handleReset} disabled={saving}>Reset</Button>
      </div>
    );
  };

  return (
    <MainLayout>
      <div className="p-6 max-w-4xl mx-auto">

        {/* Page header */}
        <div className="flex items-start justify-between mb-6">
          <div className="flex items-center gap-3">
            <Button variant="ghost" size="sm" onClick={() => navigate(`${scopeBasePath(scope)}/npcs`)}>
              <ArrowLeft className="w-4 h-4 mr-1" /> NPCs
            </Button>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-2xl font-bold">{npc?.name}</h1>
                <StatusBadge status={npc?.status} />
              </div>
              {(npc?.race || npc?.occupation) && (
                <p className="text-sm text-muted-foreground mt-0.5">
                  {[npc.race, npc.occupation].filter(Boolean).join(' · ')}
                </p>
              )}
            </div>
          </div>
          {!isGm && npc?.can_edit && (
            <Button
              variant={editing ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setEditing(v => !v); handleReset(); }}
              data-testid="npc-edit-toggle"
            >
              <Pencil className="w-4 h-4 mr-2" />
              {editing ? 'Done editing' : 'Edit'}
            </Button>
          )}
          {isGm && (
            <Button
              variant={playerView ? 'default' : 'outline'}
              size="sm"
              onClick={() => setPlayerView(v => !v)}
            >
              <Users className="w-4 h-4 mr-2" />
              {playerView ? 'Exit Player View' : 'Player View'}
            </Button>
          )}
        </div>

        {saveError && (
          <div className="mb-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm">{saveError}</div>
        )}

        {/* Portrait row */}
        <div className="flex gap-6 mb-6">
          {/* Portrait */}
          <div className="shrink-0">
            <div
              className={cn(
                'w-36 h-44 rounded-lg border-2 border-dashed overflow-hidden flex items-center justify-center bg-muted relative transition-colors',
                canChangePortrait && 'cursor-pointer hover:border-primary',
                isDragging && 'border-primary bg-primary/5',
              )}
              onClick={() => canChangePortrait && fileInputRef.current?.click()}
              onDragOver={(e) => { e.preventDefault(); if (canChangePortrait) setIsDragging(true); }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={canChangePortrait ? onDrop : undefined}
            >
              {imgUrl ? (
                <img src={imgUrl} alt={npc.name} className="w-full h-full object-cover" />
              ) : (
                <div className="flex flex-col items-center gap-1 text-muted-foreground p-2 text-center">
                  <UserCircle className="w-10 h-10 opacity-40" />
                  {canChangePortrait && <span className="text-xs">Click or drop</span>}
                </div>
              )}
              {uploading && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                  <Loader2 className="w-6 h-6 animate-spin text-white" />
                </div>
              )}
            </div>
            {canChangePortrait && (
              <div className="mt-2 flex flex-col gap-1">
                <button
                  className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload className="w-3 h-3" />
                  {imgUrl ? 'Change portrait' : 'Upload portrait'}
                </button>
                {imgUrl && (
                  <button
                    className="text-xs text-destructive hover:text-destructive/80 flex items-center gap-1"
                    onClick={handleRemovePortrait}
                    disabled={uploading}
                  >
                    <X className="w-3 h-3" /> Remove
                  </button>
                )}
                {uploadError && <p className="text-xs text-destructive">{uploadError}</p>}
              </div>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => handlePortraitFile(e.target.files?.[0])}
            />
          </div>

          {/* Quick core info (read-only in player view) */}
          <div className="flex-1 min-w-0">
            {viewOnly ? (
              <div className="grid grid-cols-2 gap-3 text-sm">
                {npc.race && <ReadOnlyField label="Race" value={npc.race} />}
                {npc.occupation && <ReadOnlyField label="Occupation" value={npc.occupation} />}
                {npc.alignment && <ReadOnlyField label="Alignment" value={npc.alignment} />}
                {npc.gender && <ReadOnlyField label="Gender" value={npc.gender} />}
                {npc.age && <ReadOnlyField label="Age" value={npc.age} />}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  {canEditField('name') && <div className="space-y-1">
                    <Label>Name</Label>
                    <Input value={editForm.name || ''} onChange={e => setField('name', e.target.value)} />
                  </div>}
                  {canEditField('status') && <div className="space-y-1">
                    <Label>Status</Label>
                    <Select value={editForm.status || 'alive'} onValueChange={v => setField('status', v)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="alive">Alive</SelectItem>
                        <SelectItem value="dead">Dead</SelectItem>
                        <SelectItem value="missing">Missing</SelectItem>
                        <SelectItem value="unknown">Unknown</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>}
                </div>
                {editsAny(['race', 'occupation', 'alignment']) && <><div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Race</Label>
                    <Input value={editForm.race || ''} onChange={e => setField('race', e.target.value)} placeholder="e.g. Elf" />
                  </div>
                  <div className="space-y-1">
                    <Label>Occupation</Label>
                    <Input value={editForm.occupation || ''} onChange={e => setField('occupation', e.target.value)} placeholder="e.g. Innkeeper" />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label>Alignment</Label>
                    <Input value={editForm.alignment || ''} onChange={e => setField('alignment', e.target.value)} placeholder="e.g. Neutral Good" />
                  </div>
                </div></>}
                {renderSectionActions(CORE_KEYS)}
              </div>
            )}
          </div>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="info">
          <TabsList className="mb-4">
            <TabsTrigger value="info">Info</TabsTrigger>
            {showBackstoryTab && <TabsTrigger value="backstory" data-testid="backstory-tab">Backstory</TabsTrigger>}
            <TabsTrigger value="relationships">Relationships</TabsTrigger>
            {isGm && !isWorld && <TabsTrigger value="player-rels">Player Relationships</TabsTrigger>}
            {/* What players can see of this NPC — its own tab, since one row per campaign/player grows long */}
            {isGm && !playerView && <TabsTrigger value="sharing" data-testid="sharing-tab">Sharing</TabsTrigger>}
            {/* Every saved version: the GM restores; a player who can edit it reads it */}
            {((isGm && !playerView) || npc?.can_edit) && (
              <TabsTrigger value="history" data-testid="history-tab">History</TabsTrigger>
            )}
          </TabsList>

          {/* ── Info Tab ── */}
          <TabsContent value="info" className="space-y-4">

            {/* Physical */}
            {(viewOnly
              ? shows('appearance') && (npc.age || npc.gender || npc.height || npc.weight || npc.appearance)
              : editsAny(PHYSICAL_KEYS)) && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <UserCircle className="w-4 h-4" /> Physical
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {viewOnly ? (
                    <div className="grid grid-cols-2 gap-3">
                      {npc.gender && <ReadOnlyField label="Gender" value={npc.gender} />}
                      {npc.age && <ReadOnlyField label="Age" value={npc.age} />}
                      {npc.height && <ReadOnlyField label="Height" value={npc.height} />}
                      {npc.weight && <ReadOnlyField label="Weight" value={npc.weight} />}
                      {npc.appearance && <div className="col-span-2"><ReadOnlyField label="Appearance" value={npc.appearance} /></div>}
                    </div>
                  ) : (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Gender</Label>
                          <Input value={editForm.gender || ''} onChange={e => setField('gender', e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label>Age</Label>
                          <Input value={editForm.age || ''} onChange={e => setField('age', e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label>Height</Label>
                          <Input value={editForm.height || ''} onChange={e => setField('height', e.target.value)} placeholder="e.g. 5'10&quot;" />
                        </div>
                        <div className="space-y-1">
                          <Label>Weight</Label>
                          <Input value={editForm.weight || ''} onChange={e => setField('weight', e.target.value)} placeholder="e.g. 160 lbs" />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label>Appearance</Label>
                        <Textarea
                          rows={3}
                          value={editForm.appearance || ''}
                          onChange={e => setField('appearance', e.target.value)}
                          placeholder="Physical description…"
                        />
                      </div>
                      {renderSectionActions(PHYSICAL_KEYS)}
                    </>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Personality */}
            {(viewOnly
              ? shows('personality') && (npc.voice || npc.personality_traits || npc.ideals || npc.bonds || npc.flaws || (npc.languages && npc.languages.length > 0))
              : editsAny(PERSONALITY_KEYS)) && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Heart className="w-4 h-4" /> Personality
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {viewOnly ? (
                    <div className="space-y-3">
                      {npc.voice && <ReadOnlyField label="Voice & Mannerisms" value={npc.voice} />}
                      {npc.personality_traits && <ReadOnlyField label="Personality Traits" value={npc.personality_traits} />}
                      {npc.ideals && <ReadOnlyField label="Ideals" value={npc.ideals} />}
                      {npc.bonds && <ReadOnlyField label="Bonds" value={npc.bonds} />}
                      {npc.flaws && <ReadOnlyField label="Flaws" value={npc.flaws} />}
                      {npc.languages && npc.languages.length > 0 && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground mb-1">Languages</p>
                          <div className="flex flex-wrap gap-1.5">
                            {npc.languages.map(l => (
                              <Badge key={l} variant="secondary" className="text-xs">{l}</Badge>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      <div className="space-y-1">
                        <Label>Voice & Mannerisms</Label>
                        <Input value={editForm.voice || ''} onChange={e => setField('voice', e.target.value)} placeholder="e.g. Deep, gravelly voice; speaks in riddles" />
                      </div>
                      <div className="space-y-1">
                        <Label>Personality Traits</Label>
                        <Textarea rows={2} value={editForm.personality_traits || ''} onChange={e => setField('personality_traits', e.target.value)} />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Ideals</Label>
                          <Textarea rows={2} value={editForm.ideals || ''} onChange={e => setField('ideals', e.target.value)} />
                        </div>
                        <div className="space-y-1">
                          <Label>Bonds</Label>
                          <Textarea rows={2} value={editForm.bonds || ''} onChange={e => setField('bonds', e.target.value)} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label>Flaws</Label>
                        <Textarea rows={2} value={editForm.flaws || ''} onChange={e => setField('flaws', e.target.value)} />
                      </div>
                      {/* Language tags */}
                      <div className="space-y-1.5">
                        <Label>Languages</Label>
                        {editForm.languages && editForm.languages.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 mb-2">
                            {editForm.languages.map(l => (
                              <span key={l} className="inline-flex items-center gap-1 text-xs px-2 py-0.5 bg-secondary rounded-full">
                                {l}
                                <button onClick={() => removeLanguage(l)} className="text-muted-foreground hover:text-foreground">
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex gap-2">
                          <Input
                            placeholder="Add language…"
                            value={langInput}
                            onChange={e => setLangInput(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addLanguage(); } }}
                            className="flex-1"
                          />
                          <Button size="sm" variant="outline" onClick={addLanguage} disabled={!langInput.trim()}>Add</Button>
                        </div>
                      </div>
                      {renderSectionActions(PERSONALITY_KEYS)}
                    </>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Narrative — player-visible */}
            {(viewOnly
              ? (shows('identity') && npc.summary) || (shows('backstory') && npc.description)
              : editsAny(NARRATIVE_KEYS)) && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="w-4 h-4" /> Narrative
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {viewOnly ? (
                    <div className="space-y-3">
                      {shows('identity') && npc.summary && <ReadOnlyField label="Summary" value={npc.summary} />}
                      {shows('backstory') && npc.description && <ReadOnlyField label="Description" value={npc.description} />}
                    </div>
                  ) : (
                    <>
                      {canEditField('summary') && <div className="space-y-1">
                        <Label>Summary</Label>
                        <Textarea rows={2} value={editForm.summary || ''} onChange={e => setField('summary', e.target.value)} placeholder="Short blurb shown on NPC cards…" />
                      </div>}
                      {canEditField('description') && <div className="space-y-1">
                        <Label>Description</Label>
                        <Textarea rows={3} value={editForm.description || ''} onChange={e => setField('description', e.target.value)} placeholder="Detailed description…" />
                      </div>}
                      {renderSectionActions(NARRATIVE_KEYS)}
                    </>
                  )}
                </CardContent>
              </Card>
            )}

            {/* GM Notes — GM only, never in player view */}
            {isGm && !playerView && (
              <Card className="border-amber-500/30 bg-amber-50/5">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Scroll className="w-4 h-4" /> GM Notes
                    <Badge variant="outline" className="text-xs ml-auto font-normal text-amber-600 border-amber-500/50">Private</Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    rows={4}
                    value={editForm.gm_notes || ''}
                    onChange={e => setField('gm_notes', e.target.value)}
                    placeholder="Private notes only you can see…"
                  />
                  {renderSectionActions(NOTES_KEYS)}
                </CardContent>
              </Card>
            )}

            {/* Location & Media */}
            {(viewOnly
              ? (shows('whereabouts') && npc.last_known_location_id) || (shows('personality') && npc.theme_music_url)
              : editsAny(LOCATION_KEYS)) && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <MapPin className="w-4 h-4" /> Location & Media
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {viewOnly ? (
                    <div className="space-y-3">
                      {shows('whereabouts') && npc.last_known_location_id && (() => {
                        const loc = allLocations.find(l => l.id === npc.last_known_location_id);
                        return loc ? (
                          <div>
                            <p className="text-xs font-medium text-muted-foreground mb-0.5">Last Known Location</p>
                            <button
                              className="text-sm text-primary hover:underline flex items-center gap-1"
                              onClick={() => navigate(`${scopeBasePath(scope)}/locations/${loc.id}`)}
                            >
                              <MapPin className="w-3.5 h-3.5" /> {loc.name}
                            </button>
                            {npc.last_seen_notes && <p className="text-xs text-muted-foreground mt-1">{npc.last_seen_notes}</p>}
                          </div>
                        ) : null;
                      })()}
                      {shows('personality') && npc.theme_music_url && (
                        <div>
                          <p className="text-xs font-medium text-muted-foreground mb-1 flex items-center gap-1">
                            <Music className="w-3.5 h-3.5" /> Theme Music
                          </p>
                          <MusicPlayer src={npc.theme_music_url} />
                        </div>
                      )}
                    </div>
                  ) : (
                    <>
                      {editsAny(['last_known_location_id', 'last_seen_notes']) && <><div className="space-y-1">
                        <Label>Last Known Location</Label>
                        <Select
                          value={String(editForm.last_known_location_id || '__none__')}
                          onValueChange={v => setField('last_known_location_id', v === '__none__' ? '' : v)}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="None set" />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="__none__">None</SelectItem>
                            {allLocations.map(loc => (
                              <SelectItem key={loc.id} value={String(loc.id)}>{loc.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-1">
                        <Label>Last Seen Notes</Label>
                        <Input
                          value={editForm.last_seen_notes || ''}
                          onChange={e => setField('last_seen_notes', e.target.value)}
                          placeholder="e.g. Spotted near the docks, heading east…"
                        />
                      </div></>}
                      {canEditField('theme_music_url') && <div className="space-y-2">
                        <Label>Theme Music</Label>
                        <Input
                          value={editForm.theme_music_url || ''}
                          onChange={e => setField('theme_music_url', e.target.value)}
                          placeholder="Paste a Spotify, YouTube, or audio link…"
                        />
                        <div className="flex items-center gap-2">
                          <input
                            ref={musicInputRef}
                            type="file"
                            accept="audio/*,video/mp4,.mp3,.ogg,.wav,.m4a,.aac,.flac,.mp4,.webm"
                            className="hidden"
                            onChange={e => { handleMusicFile(e.target.files?.[0]); e.target.value = ''; }}
                          />
                          <Button type="button" variant="outline" size="sm"
                            onClick={() => musicInputRef.current?.click()} disabled={musicUploading}>
                            <Upload className="w-4 h-4 mr-1" />
                            {musicUploading ? 'Uploading…' : 'Upload audio'}
                          </Button>
                          {npc.theme_music_url && (
                            <Button type="button" variant="ghost" size="sm" onClick={handleRemoveMusic}>
                              <X className="w-4 h-4 mr-1" /> Remove
                            </Button>
                          )}
                        </div>
                        {npc.theme_music_url && <MusicPlayer src={npc.theme_music_url} />}
                      </div>}
                      {renderSectionActions(LOCATION_KEYS)}
                    </>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Combat Stats — read-only for a player the GM shared them with */}
            {(viewOnly || !isGm) && showCombatStats && shows('stats') && npc.stats && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Shield className="w-4 h-4" /> Combat Stats
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <pre className="text-xs font-mono whitespace-pre-wrap">{JSON.stringify(npc.stats, null, 2)}</pre>
                </CardContent>
              </Card>
            )}

            {/* Combat Stats — GM editor, only when the campaign uses the rules */}
            {isGm && !playerView && showCombatStats && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Shield className="w-4 h-4" /> Combat Stats
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <Textarea
                    rows={6}
                    value={editForm.stats || ''}
                    onChange={e => setField('stats', e.target.value)}
                    placeholder={'{\n  "AC": 15,\n  "HP": 45,\n  "CR": "2"\n}'}
                    className="font-mono text-xs"
                  />
                  <p className="text-xs text-muted-foreground mt-1.5">Freeform JSON — any structure you like.</p>
                  {renderSectionActions(['stats'])}
                </CardContent>
              </Card>
            )}

            {/* Timeline Events */}
            {(viewOnly || !isGm ? timelineEvents.length > 0 : true) && (
              <Card>
                <CardHeader className="pb-3 flex flex-row items-center justify-between">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Clock className="w-4 h-4" /> Timeline Events
                    <span className="text-muted-foreground font-normal text-sm">({timelineEvents.length})</span>
                  </CardTitle>
                  {isGm && !playerView && (
                    <button
                      data-testid="timeline-events-toggle"
                      onClick={() => {
                        setShowAddEventLink(v => !v);
                        setAddEventMode('link');
                        setEventLinkSelectedId(''); setEventLinkDesc('');
                        setNewEventTitle(''); setNewEventDesc(''); setNewEventEraId('__none__');
                        setNewEventYear(''); setNewEventMonth('__none__'); setNewEventDay(''); setNewEventVisible(false);
                      }}
                      className="p-1 rounded hover:bg-muted"
                    >
                      {showAddEventLink ? <X className="w-4 h-4 text-muted-foreground" /> : <Plus className="w-4 h-4 text-muted-foreground" />}
                    </button>
                  )}
                </CardHeader>
                <CardContent className="pt-0 space-y-2">
                  {timelineEvents.length === 0 && !showAddEventLink && (
                    <p className="text-sm text-muted-foreground">No timeline events linked to this NPC.</p>
                  )}
                  {timelineEvents.map(ev => (
                    <div key={ev.id} className="flex items-start justify-between gap-2 py-1 border-b border-border/50 last:border-0">
                      <div className="text-sm space-y-0.5 min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            to={`${scopeBasePath(scope)}/timeline`}
                            className="font-medium hover:underline"
                          >
                            {ev.title}
                          </Link>
                          {isGm && !playerView && ev.is_shared === false && (
                            <Badge variant="outline" className="text-xs gap-1 shrink-0">
                              <EyeOff className="w-3 h-3" /> Not shared
                            </Badge>
                          )}
                        </div>
                        {ev.era_dates && ev.era_dates.length > 0 ? (
                          <p className="text-xs text-muted-foreground">
                            {ev.era_dates.map((d, i) => (
                              <span key={d.era_id}>{i > 0 && ' · '}{d.year} {d.abbreviation}</span>
                            ))}
                          </p>
                        ) : (
                          <p className="text-xs text-muted-foreground italic">Unknown date</p>
                        )}
                      </div>
                      {isGm && !playerView && (
                        <button
                          data-testid={`unlink-event-${ev.id}`}
                          onClick={() => handleUnlinkEvent(ev.id)}
                          disabled={deletingEventId === ev.id}
                          className="shrink-0 p-0.5 rounded hover:bg-destructive/10 mt-0.5"
                        >
                          {deletingEventId === ev.id
                            ? <Loader2 className="w-3.5 h-3.5 animate-spin text-muted-foreground" />
                            : <X className="w-3.5 h-3.5 text-destructive" />}
                        </button>
                      )}
                    </div>
                  ))}

                  {isGm && !playerView && showAddEventLink && (
                    <div className="pt-2 border-t border-border space-y-3">
                      {/* Mode toggle */}
                      <div className="flex gap-0.5 p-0.5 bg-muted rounded-md">
                        <button
                          className={cn('flex-1 py-1 rounded text-xs font-medium transition-colors', addEventMode === 'link' ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                          onClick={() => setAddEventMode('link')}
                        >
                          Link existing
                        </button>
                        <button
                          className={cn('flex-1 py-1 rounded text-xs font-medium transition-colors', addEventMode === 'create' ? 'bg-background shadow-sm' : 'text-muted-foreground hover:text-foreground')}
                          onClick={() => setAddEventMode('create')}
                        >
                          Create new
                        </button>
                      </div>

                      {addEventMode === 'link' ? (
                        <div className="space-y-2">
                          <Select value={eventLinkSelectedId} onValueChange={setEventLinkSelectedId}>
                            <SelectTrigger className="h-8 text-sm">
                              <SelectValue placeholder="Select event…" />
                            </SelectTrigger>
                            <SelectContent>
                              {allEvents
                                .filter(o => !timelineEvents.some(e => e.id === o.id))
                                .map(o => (
                                  <SelectItem key={o.id} value={String(o.id)}>{o.name}</SelectItem>
                                ))}
                            </SelectContent>
                          </Select>
                          <Input
                            placeholder="Description (optional)"
                            className="h-8 text-sm"
                            value={eventLinkDesc}
                            onChange={e => setEventLinkDesc(e.target.value)}
                          />
                          <div className="flex gap-2">
                            <Button
                              size="sm" className="h-7 text-xs"
                              onClick={() => handleLinkEvent(Number(eventLinkSelectedId), eventLinkDesc || undefined)}
                              disabled={!eventLinkSelectedId || addingEventLink}
                            >
                              {addingEventLink ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Add'}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowAddEventLink(false)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2">
                          <div>
                            <Label className="text-xs">Event Title *</Label>
                            <Input
                              className="h-8 text-sm"
                              placeholder="What happened?"
                              value={newEventTitle}
                              onChange={e => setNewEventTitle(e.target.value)}
                            />
                          </div>
                          <div>
                            <Label className="text-xs">Description <span className="font-normal text-muted-foreground">(optional)</span></Label>
                            <Input
                              className="h-8 text-sm"
                              placeholder="Brief description…"
                              value={newEventDesc}
                              onChange={e => setNewEventDesc(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs text-muted-foreground">Date <span className="font-normal">(optional)</span></Label>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <Label className="text-xs">Era</Label>
                                <Select value={newEventEraId} onValueChange={setNewEventEraId}>
                                  <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="None" /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">None</SelectItem>
                                    {calendarEras.map(era => (
                                      <SelectItem key={era.id} value={String(era.id)}>{era.name} ({era.abbreviation})</SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label className="text-xs">Year</Label>
                                <Input
                                  className="h-8 text-sm"
                                  placeholder="e.g. 3739"
                                  value={newEventYear}
                                  onChange={e => setNewEventYear(e.target.value)}
                                />
                              </div>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <Label className="text-xs">Month</Label>
                                <Select value={newEventMonth} onValueChange={setNewEventMonth}>
                                  <SelectTrigger className="h-8 text-sm"><SelectValue placeholder="—" /></SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="__none__">—</SelectItem>
                                    {calendarMonths.map(m => (
                                      <SelectItem key={m.order_index} value={String(m.order_index)}>
                                        {m.name || `Month ${m.order_index}`}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              </div>
                              <div>
                                <Label className="text-xs">Day</Label>
                                <Input
                                  type="number"
                                  className="h-8 text-sm"
                                  placeholder="1"
                                  value={newEventDay}
                                  onChange={e => setNewEventDay(e.target.value)}
                                />
                              </div>
                            </div>
                          </div>
                          {!isWorld && (
                            <label className="flex items-center gap-2 text-xs cursor-pointer select-none">
                              <input
                                type="checkbox"
                                checked={newEventVisible}
                                onChange={e => setNewEventVisible(e.target.checked)}
                              />
                              Share with this campaign
                            </label>
                          )}
                          <div className="flex gap-2">
                            <Button
                              size="sm" className="h-7 text-xs"
                              onClick={handleCreateAndLinkEvent}
                              disabled={!newEventTitle.trim() || addingEventLink}
                            >
                              {addingEventLink ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Create & Link'}
                            </Button>
                            <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => setShowAddEventLink(false)}>
                              Cancel
                            </Button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Sessions — a campaign's; not shown when building the world on its own */}
            {!isWorld && (viewOnly || !isGm ? sessions.length > 0 : true) && (
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Scroll className="w-4 h-4" /> Sessions
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  {sessions.length === 0 ? (
                    <p className="text-sm text-muted-foreground">No session notes linked to this NPC.</p>
                  ) : (
                    <div className="space-y-2">
                      {sessions.map(s => (
                        <div key={s.id} className="text-sm space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <button
                              className="font-medium text-left hover:underline text-primary/90"
                              onClick={() => navigate(`${scopeBasePath(scope)}/sessions/${s.id}`)}
                            >
                              {s.session_number != null ? `#${s.session_number} — ` : ''}{s.title}
                            </button>
                            {isGm && !playerView && s.is_shared === false && (
                              <Badge variant="outline" className="text-xs gap-1 shrink-0">
                                <EyeOff className="w-3 h-3" /> Not shared
                              </Badge>
                            )}
                          </div>
                          {s.real_world_date && (
                            <p className="text-xs text-muted-foreground">{s.real_world_date}</p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}
          </TabsContent>

          {/* ── Relationships Tab ── */}
          <TabsContent value="relationships">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="font-semibold text-sm">NPC Relationships</h3>
                {isGm && !playerView && (
                  <Button size="sm" onClick={() => setShowAddRel(true)}>
                    <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Relationship
                  </Button>
                )}
              </div>

              {relationships.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-40 text-center text-muted-foreground">
                  <Users className="w-8 h-8 mb-2 opacity-40" />
                  <p className="text-sm">No NPC relationships recorded yet.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {relationships.map(rel => {
                    const otherId = getOtherNpcId(rel);
                    const other = fullNpcMap[otherId];
                    return (
                      <Card key={rel.id}>
                        <CardContent className="p-3 flex items-start gap-3">
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-0.5">
                              <button
                                className="font-medium text-sm text-primary hover:underline flex items-center gap-1"
                                onClick={() => navigate(`${scopeBasePath(scope)}/npcs/${otherId}`)}
                              >
                                {other?.name || `NPC #${otherId}`}
                                <ExternalLink className="w-3 h-3" />
                              </button>
                              <Badge variant="secondary" className="text-xs">{rel.relationship_type}</Badge>
                            </div>
                            {rel.description && <p className="text-xs text-muted-foreground">{rel.description}</p>}
                          </div>
                          {isGm && !playerView && (
                            <button
                              onClick={() => handleDeleteRelationship(rel.id)}
                              disabled={deletingRelId === rel.id}
                              className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
                            >
                              {deletingRelId === rel.id
                                ? <Loader2 className="w-4 h-4 animate-spin" />
                                : <Trash2 className="w-4 h-4" />}
                            </button>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              )}

              {/* Places in this NPC's story — made or linked from here (backend gm/worlds/anchors.py). A player who can
                  edit the NPC (their legend) creates and links them; what they make is shared like the NPC. */}
              <div className="pt-3">
                <LinkedContentBlock key={`npc-${npc.id}-location`} anchorType="npc" anchorId={npc.id}
                  contentType="location" canManage={isGm ? !playerView : !!npc.can_edit} />
              </div>
            </div>
          </TabsContent>

          {/* ── Sharing Tab (GM only): the "Shared with" picker ── */}
          {isGm && !playerView && (
            <TabsContent value="sharing">
              <RevealControl
                worldId={npc.world_id}
                contentType="npc"
                contentId={npc.id}
                label="this NPC"
                onSharedChange={shared => setNpc(n => ({ ...n, is_shared: shared }))}
              />
            </TabsContent>
          )}

          {/* ── Backstory Tab: rich text, the same editor as session notes ── */}
          {showBackstoryTab && (
            <TabsContent value="backstory">
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <BookOpen className="w-4 h-4" /> Backstory
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <RichTextEditor
                    // The editor is built editable or not once; remount it when that changes (Edit / Player View).
                    key={viewOnly || !canEditField('backstory') ? 'read' : 'edit'}
                    content={viewOnly || !canEditField('backstory') ? toRichHtml(npc.backstory) : editForm.backstory}
                    onChange={html => setField('backstory', normalizeRichHtml(html))}
                    readOnly={viewOnly || !canEditField('backstory')}
                    placeholder="History and background…"
                  />
                  {renderSectionActions(BACKSTORY_KEYS)}
                </CardContent>
              </Card>
            </TabsContent>
          )}

          {/* ── History Tab: every saved version (gm/worlds/revisions.py) ── */}
          {((isGm && !playerView) || npc?.can_edit) && (
            <TabsContent value="history">
              <RevisionHistory
                worldId={npc.world_id}
                contentType="npc"
                contentId={npc.id}
                isGm={isGm}
                fieldLabels={FIELD_LABELS}
                formatField={(key, value) => {
                  if (key === 'last_known_location_id') return allLocations.find(l => l.id === value)?.name;
                  if (key === 'backstory') {
                    return <div className="rich-content" dangerouslySetInnerHTML={{ __html: sanitizeHtml(toRichHtml(value)) }} />;
                  }
                  return undefined;
                }}
                onRestored={loadAll}
              />
            </TabsContent>
          )}

          {/* ── Player Relationships Tab (GM only) ── */}
          {isGm && (
            <TabsContent value="player-rels">
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-sm">Player Relationships</h3>
                  {!playerView && (
                    <Button size="sm" onClick={() => setShowAddPlayerRel(true)}>
                      <Plus className="w-3.5 h-3.5 mr-1.5" /> Add Relationship
                    </Button>
                  )}
                </div>

                {playerRelationships.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-40 text-center text-muted-foreground">
                    <Users className="w-8 h-8 mb-2 opacity-40" />
                    <p className="text-sm">No player relationships recorded yet.</p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {playerRelationships.map(rel => {
                      const member = campaignMembers.find(m => m.user_id === rel.user_id || m.user?.id === rel.user_id);
                      const username = member?.user?.username || rel.user?.username || `User #${rel.user_id}`;
                      return (
                        <Card key={rel.id}>
                          <CardContent className="p-3 flex items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 mb-0.5">
                                <span className="font-medium text-sm">{username}</span>
                                <Badge variant="secondary" className="text-xs">{rel.relationship_type}</Badge>
                              </div>
                              {rel.description && <p className="text-xs text-muted-foreground">{rel.description}</p>}
                            </div>
                            {!playerView && (
                              <button
                                onClick={() => handleDeletePlayerRelationship(rel.id)}
                                disabled={deletingPlayerRelId === rel.id}
                                className="shrink-0 text-muted-foreground hover:text-destructive transition-colors"
                              >
                                {deletingPlayerRelId === rel.id
                                  ? <Loader2 className="w-4 h-4 animate-spin" />
                                  : <Trash2 className="w-4 h-4" />}
                              </button>
                            )}
                          </CardContent>
                        </Card>
                      );
                    })}
                  </div>
                )}
              </div>
            </TabsContent>
          )}
        </Tabs>

        {/* Add NPC Relationship Dialog */}
        <Dialog open={showAddRel} onOpenChange={setShowAddRel}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add NPC Relationship</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Related NPC *</Label>
                <Select value={relForm.related_npc_id} onValueChange={v => setRelForm(f => ({ ...f, related_npc_id: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select an NPC…" />
                  </SelectTrigger>
                  <SelectContent>
                    {allNpcs.map(n => (
                      <SelectItem key={n.id} value={String(n.id)}>{n.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Relationship Type *</Label>
                <Input
                  placeholder="e.g. Ally, Rival, Family, Employer"
                  value={relForm.relationship_type}
                  onChange={e => setRelForm(f => ({ ...f, relationship_type: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  rows={2}
                  placeholder="Additional context…"
                  value={relForm.description}
                  onChange={e => setRelForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAddRel(false)}>Cancel</Button>
              <Button
                onClick={handleAddRelationship}
                disabled={addingRel || !relForm.related_npc_id || !relForm.relationship_type.trim()}
              >
                {addingRel ? 'Adding…' : 'Add Relationship'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Add Player Relationship Dialog */}
        <Dialog open={showAddPlayerRel} onOpenChange={setShowAddPlayerRel}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle>Add Player Relationship</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label>Player *</Label>
                <Select value={playerRelForm.user_id} onValueChange={v => setPlayerRelForm(f => ({ ...f, user_id: v }))}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a player…" />
                  </SelectTrigger>
                  <SelectContent>
                    {campaignMembers
                      .filter(m => m.role === 'player')
                      .map(m => (
                        <SelectItem key={m.user_id || m.user?.id} value={String(m.user_id || m.user?.id)}>
                          {m.user?.username || `Player #${m.user_id}`}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Relationship Type *</Label>
                <Input
                  placeholder="e.g. Ally, Hostile, Neutral, Mentor"
                  value={playerRelForm.relationship_type}
                  onChange={e => setPlayerRelForm(f => ({ ...f, relationship_type: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Description</Label>
                <Textarea
                  rows={2}
                  placeholder="Additional context…"
                  value={playerRelForm.description}
                  onChange={e => setPlayerRelForm(f => ({ ...f, description: e.target.value }))}
                />
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setShowAddPlayerRel(false)}>Cancel</Button>
              <Button
                onClick={handleAddPlayerRelationship}
                disabled={addingPlayerRel || !playerRelForm.user_id || !playerRelForm.relationship_type.trim()}
              >
                {addingPlayerRel ? 'Adding…' : 'Add Relationship'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

      </div>
    </MainLayout>
  );
}
