import React, { useState, useEffect, useRef, useCallback, useLayoutEffect } from 'react';
import { pinPlacedChildren } from '@/locations/locationHierarchy';
import { useNavigate, useParams } from 'react-router-dom';
import MainLayout from '../../shared/components/layout/MainLayout';
import locationService, { mapImageUrl } from '../locationService';
import { mapNpcImageUrl } from '../../npcs/npcService';
import organizationService from '@/organizations/organizationService';
import LinkEventForm from '../LinkEventForm';
import { OrganizationLinks } from '@/organizations/LinkedOrganizations';
import settingsService from '../../settings/settingsService';
import sessionService from '../../sessions/sessionService';
import { cn } from '@/lib/utils';
import { HOVER_REVEAL } from '@/shared/hoverReveal';
import { dateQualifierPrefix } from '../../timeline/dateQualifier';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import {
  ArrowLeft, EyeOff, Pencil, Trash2, Upload, Plus, MapPin, X, Check, Map, Loader2, ZoomIn, ZoomOut, Maximize2, Minimize2, Link, Users, ExternalLink, Move, UserCircle, Shield, Leaf, Wind, Sword, BookOpen, LandPlot, GitBranch, Clock, Scroll, Eye,
} from 'lucide-react';
import { useContentScope, scopeBasePath, isWorldScope } from '@/shared/contentScope';
import RevealControl from '@/shared/components/RevealControl';
import { asPlayersSee } from '@/shared/playerPreview';
import RevisionHistory from '@/shared/components/RevisionHistory';

const ZOOM_MIN = 0.25;
const ZOOM_MAX = 4;
const ZOOM_STEP = 0.25;
/** A pin's popup opens toward the middle of the map, so a pin near an edge does not push it off a phone. */
const pinPopupAlign = (x) => (x < 30 ? 'left-0' : x > 70 ? 'right-0' : 'left-1/2 -translate-x-1/2');
/** Below Tailwind's `md`: the Maps tab's stacked phone layout. */
const isPhoneWidth = () => !!window.matchMedia?.('(max-width: 767px)').matches;
/** Clamp a zoom to the allowed range, in whole percents (a pinch gives any value in between). */
const clampZoom = (z) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100));

const EMPTY_EDIT_FORM = (loc) => ({
  name: loc.name,
  description: loc.description || '',
  gm_notes: loc.gm_notes || '',
  location_type: loc.location_type || '',
  status: loc.status || '',
  // Hierarchy
  parent_location_id: loc.parent_location_id ?? null,
  is_top_level: loc.is_top_level ?? false,
  is_unknown: loc.is_unknown ?? false,
  // Environment
  weather: loc.weather || '',
  plant_life: loc.plant_life || '',
  animal_life: loc.animal_life || '',
  terrain: loc.terrain || '',
  climate: loc.climate || '',
  // Lore & Culture
  history: loc.history || '',
  rumors: loc.rumors || '',
  government: loc.government || '',
  religion: loc.religion || '',
  economy: loc.economy || '',
  // Adventure
  threats: loc.threats || '',
  available_services: loc.available_services || '',
  points_of_interest: loc.points_of_interest || '',
});

// Module scope on purpose: components declared inside another component are a new type on every
// render, remounting their subtree. See src/test/noNestedComponents.test.js.
function SaveResetButtons({ onReset, onSave, saving }) {
  return (
    <div className="flex gap-2 pt-2 border-t">
      <Button size="sm" onClick={onSave} disabled={saving}>
        {saving ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Check className="w-4 h-4 mr-1" />}
        {saving ? 'Saving…' : 'Save Changes'}
      </Button>
      <Button size="sm" variant="outline" onClick={onReset}>Reset</Button>
    </div>
  );
}

// Read-only text block — only rendered in player view when non-empty.
// The page's topic tabs, in order (Maps & Pins comes first; Sharing and History last).
const TOPIC_TABS = [
  ['details', 'Details'], ['lore', 'Lore'], ['environment', 'Environment'], ['adventure', 'Adventure'],
  ['hierarchy', 'Hierarchy'], ['npcs', 'NPCs'], ['organizations', 'Organizations'],
  ['timeline', 'Timeline'], ['sessions', 'Sessions'],
];

function PlayerField({ label, value }) {
  if (!value) return null;
  return (
    <div>
      <p className="text-muted-foreground text-xs uppercase tracking-wide mb-1">{label}</p>
      <p className="whitespace-pre-wrap text-sm">{value}</p>
    </div>
  );
}

/** No MainLayout when the panel is embedded in another page (the Locations page shows the top-level location). */
function Shell({ embedded, children }) {
  return embedded ? children : <MainLayout>{children}</MainLayout>;
}

/**
 * The location's own address. The top-level location has none: its page IS the Locations page (Robert, 2026-12-08:
 * "the top level page should just be where we start"), so its address redirects there — and works again once the
 * location stops being the top level.
 */
export default function LocationDetail() {
  const { locationId } = useParams();
  return <LocationPanel locationId={locationId} />;
}

/**
 * Everything about one location: header, Maps & Pins, Info, Sharing, and the dialogs that edit them.
 * `embedded` (LocationList, for the top-level location): no layout, no back button, and the host's Player View
 * (`playerView`) instead of its own; `onChanged(updated)` tells the host after an edit (name, top-level flag).
 */
export function LocationPanel({ locationId, embedded = false, playerView: hostPlayerView = false, onChanged }) {
  const navigate = useNavigate();
  const { scope, isWorld, isGm, name: scopeName } = useContentScope();
  const [loadedLocation, setLocation] = useState(null);
  const [allLocations, setAllLocations] = useState([]);
  const [locationListItem, setLocationListItem] = useState(null);
  const [maps, setMaps] = useState([]);
  const [selectedMap, setSelectedMap] = useState(null);
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [ownPlayerView, setPlayerView] = useState(false);
  const playerView = embedded ? hostPlayerView : ownPlayerView;
  // Player View cuts the location to what is shared with someone, as the server does for a player.
  const location = isGm && playerView ? asPlayersSee(loadedLocation) : loadedLocation;

  // Edit location state
  const [editForm, setEditForm] = useState({});
  const [saving, setSaving] = useState(false);
  // A player with edit rights switches the topic tabs into the edit cards (the GM is always in them).
  const [editing, setEditing] = useState(false);
  const [tab, setTab] = useState('maps');

  // Map upload state
  const [showUpload, setShowUpload] = useState(false);
  const [uploadName, setUploadName] = useState('');
  const [uploadFile, setUploadFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [uploadPreview, setUploadPreview] = useState(null);
  const [uploadError, setUploadError] = useState('');
  // A failed UPLOAD shows inside the dialog, not the page banner behind it (which a later success never cleared).
  const [uploadFailure, setUploadFailure] = useState('');
  const fileInputRef = useRef(null);

  // Zoom state
  const [zoom, setZoom] = useState(1);
  // Explore mode: thumbnail strip hidden, viewer fills the page
  const [exploring, setExploring] = useState(false);
  // Drag-to-pan: where the drag started and whether it moved far enough to count as a drag
  const [panning, setPanning] = useState(false);
  const panRef = useRef(null);
  const suppressClickRef = useRef(false);
  const scrollElRef = useRef(null);
  const wheelCleanupRef = useRef(null);
  // Touch: every pointer on the map (two = a pinch), the zoom as of the last render, and the map point
  // a zoom should keep under the fingers or the cursor (applied once the new size is laid out).
  const pointersRef = useRef(new globalThis.Map()) // `Map` here is the lucide icon;
  const zoomRef = useRef(1);
  const pendingAnchorRef = useRef(null);
  const canvasRef = useRef(null);

  // Which pin's tooltip is open (toggled by click)
  const [openPinId, setOpenPinId] = useState(null);

  // Pin state
  const [addingPin, setAddingPin] = useState(false);
  const [pendingPin, setPendingPin] = useState(null);
  const [pinForm, setPinForm] = useState({ label: '', description: '', linked_location_id: '' });
  const [showPinDialog, setShowPinDialog] = useState(false);
  const [savingPin, setSavingPin] = useState(false);
  const [editingPin, setEditingPin] = useState(null);
  const [movingPin, setMovingPin] = useState(null);

  // Inline new-location creation inside the pin dialog
  const [showNewLocInPin, setShowNewLocInPin] = useState(false);
  const [newLocForm, setNewLocForm] = useState({ name: '', location_type: '', status: '' });
  const [creatingLoc, setCreatingLoc] = useState(false);

  // Location NPCs state
  const [locationNpcs, setLocationNpcs] = useState([]);
  const [showAddNpc, setShowAddNpc] = useState(false);
  const [campaignNpcs, setCampaignNpcs] = useState([]);
  const [npcForm, setNpcForm] = useState({ npc_id: '', description: '' });
  const [addingNpc, setAddingNpc] = useState(false);
  const [loadingNpcs, setLoadingNpcs] = useState(false);

  // Timeline events linked to this location
  const [timelineEvents, setTimelineEvents] = useState([]);

  // Organizations linked to this location
  const [organizations, setOrganizations] = useState([]);

  // Sessions linked to this location
  const [sessions, setSessions] = useState([]);

  useEffect(() => {
    if (!scope) { navigate('/campaigns'); return; }
    loadAll(scope, locationId);
  }, [scope, locationId]); // eslint-disable-line react-hooks/exhaustive-deps

  const loadAll = async (scope, locId) => {
    setLoading(true);
    setError('');
    try {
      const [loc, mapList, allLocs, npcs, events, sessionsData, orgs] = await Promise.all([
        locationService.getLocation(scope, locId),
        locationService.getMaps(scope, locId),
        locationService.getLocations(scope),
        locationService.getLocationNpcs(scope, locId),
        settingsService.getEventsForLocation(scope, locId).catch(() => []),
        (isWorldScope(scope) ? Promise.resolve([]) : sessionService.listSessions(scope, { location_id: locId })).catch(() => []),
        organizationService.getLinkedOrganizations(scope, 'location', locId).catch(() => []),
      ]);
      if (!embedded && loc.is_top_level) {
        navigate(`${scopeBasePath(scope)}/locations`, { replace: true });
        return;
      }
      setLocation(loc);
      setEditForm(EMPTY_EDIT_FORM(loc));
      setMaps(mapList);
      const lid = parseInt(locId);
      setLocationListItem(allLocs.find(l => l.id === lid) || null);
      setAllLocations(allLocs.filter(l => l.id !== lid));
      setLocationNpcs(npcs);
      setTimelineEvents(events);
      setSessions(sessionsData);
      setOrganizations(orgs);
      if (mapList.length > 0) await selectMap(scope, locId, mapList[0]);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to load location');
    } finally {
      setLoading(false);
    }
  };

  const selectMap = async (scope, locId, map) => {
    setSelectedMap(map);
    setZoom(1);
    setOpenPinId(null);
    setMovingPin(null);
    setAddingPin(false);
    try {
      const pinList = await locationService.getPins(scope, locId, map.id);
      setPins(pinList);
    } catch {
      setPins([]);
    }
  };

  const refreshPins = async () => {
    if (!selectedMap || !scope) return;
    const pinList = await locationService.getPins(scope, locationId, selectedMap.id);
    setPins(pinList);
  };

  const handleSaveEdit = async () => {
    setSaving(true);
    try {
      // A player sends only what they may change (the server refuses anything else — visibility.require_editable).
      const payload = isGm ? editForm : Object.fromEntries(
        (location.editable_fields || []).filter(k => k in editForm).map(k => [k, editForm[k]]));
      const updated = await locationService.updateLocation(scope, locationId, payload);
      setLocation(updated);
      onChanged?.(updated);
      // Made the top level: its page is now the Locations page
      if (!embedded && updated.is_top_level) navigate(`${scopeBasePath(scope)}/locations`, { replace: true });
      // Refresh hierarchy fields — backend may have auto-cleared conflicting flags
      setEditForm(f => ({
        ...f,
        parent_location_id: updated.parent_location_id ?? null,
        is_top_level: updated.is_top_level ?? false,
        is_unknown: updated.is_unknown ?? false,
      }));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save');
    } finally {
      setSaving(false);
    }
  };

  const MAX_UPLOAD_MB = 100;

  const handleFileChange = (e) => {
    const f = e.target.files[0];
    if (!f) return;
    setUploadError('');
    setUploadFailure('');
    if (f.size > MAX_UPLOAD_MB * 1024 * 1024) {
      setUploadError(`File is ${(f.size / 1024 / 1024).toFixed(1)} MB — maximum is ${MAX_UPLOAD_MB} MB.`);
      e.target.value = '';
      return;
    }
    setUploadFile(f);
    setUploadPreview(URL.createObjectURL(f));
  };

  const handleUploadMap = async () => {
    if (!uploadFile || !uploadName.trim()) return;
    setUploading(true);
    setUploadFailure('');
    try {
      const newMap = await locationService.uploadMap(scope, locationId, uploadName, uploadFile);
      const updatedMaps = [...maps, newMap];
      setMaps(updatedMaps);
      setShowUpload(false);
      setUploadName('');
      setUploadFile(null);
      setUploadPreview(null);
      setError(''); // a stale banner from an earlier failure must not outlive a success
      await selectMap(scope, locationId, newMap);
    } catch (err) {
      setUploadFailure(err.response?.data?.detail || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDeleteMap = async (mapId, e) => {
    e.stopPropagation();
    if (!window.confirm('Delete this map? This will also remove all its pins.')) return;
    try {
      await locationService.deleteMap(scope, locationId, mapId);
      const remaining = maps.filter(m => m.id !== mapId);
      setMaps(remaining);
      if (selectedMap?.id === mapId) {
        if (remaining.length > 0) await selectMap(scope, locationId, remaining[0]);
        else { setSelectedMap(null); setPins([]); }
      }
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete map');
    }
  };

  // The share dialogs report whether the piece is now shared with anyone, for the GM's markers.
  const handleMapSharedChange = (mapId, shared) => {
    setMaps(prev => prev.map(m => m.id === mapId ? { ...m, is_shared: shared } : m));
    if (selectedMap?.id === mapId) setSelectedMap(prev => ({ ...prev, is_shared: shared }));
  };
  const handlePinSharedChange = (pinId, shared) => {
    setPins(prev => prev.map(p => p.id === pinId ? { ...p, is_shared: shared } : p));
  };

  const handleCreateLocInPin = async () => {
    if (!newLocForm.name.trim()) return;
    setCreatingLoc(true);
    try {
      const created = await locationService.createLocation(scope, {
        name: newLocForm.name,
        location_type: newLocForm.location_type,
        status: newLocForm.status,
        description: '',
        gm_notes: '',
      });
      setAllLocations(prev => [...prev, created]);
      setPinForm(f => ({ ...f, linked_location_id: String(created.id) }));
      setShowNewLocInPin(false);
      setNewLocForm({ name: '', location_type: '', status: '' });
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to create location');
    } finally {
      setCreatingLoc(false);
    }
  };

  // NPC handlers
  const handleOpenAddNpc = async () => {
    setShowAddNpc(true);
    setNpcForm({ npc_id: '', description: '' });
    setLoadingNpcs(true);
    try {
      const npcs = await locationService.getCampaignNpcs(scope);
      const linked = new Set(locationNpcs.map(n => n.npc_id));
      setCampaignNpcs(npcs.filter(n => !linked.has(n.id)));
    } catch {
      setCampaignNpcs([]);
    } finally {
      setLoadingNpcs(false);
    }
  };

  const handleAddNpc = async () => {
    if (!npcForm.npc_id) return;
    setAddingNpc(true);
    try {
      const added = await locationService.addLocationNpc(scope, locationId, {
        npc_id: parseInt(npcForm.npc_id),
        description: npcForm.description || null,
      });
      setLocationNpcs(prev => [...prev, added]);
      setShowAddNpc(false);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to add NPC');
    } finally {
      setAddingNpc(false);
    }
  };

  const handleRemoveNpc = async (lnId) => {
    if (!window.confirm('Remove this NPC from this location?')) return;
    try {
      await locationService.removeLocationNpc(scope, locationId, lnId);
      setLocationNpcs(prev => prev.filter(n => n.id !== lnId));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove NPC');
    }
  };

  // Zoom controls
  const adjustZoom = (delta) => setZoom(z => clampZoom(z + delta));
  // The wheel listener is attached natively: React's onWheel is passive, so its preventDefault
  // was ignored and the page scrolled while the map zoomed. The wheel zooms toward the cursor.
  const setMapScrollEl = useCallback((el) => {
    wheelCleanupRef.current?.();
    wheelCleanupRef.current = null;
    scrollElRef.current = el;
    if (!el) return;
    const onWheel = (e) => {
      e.preventDefault();
      const frac = mapFractionAt(e.clientX, e.clientY);
      // zoomToward only reads refs and setZoom, so this first render's copy stays correct.
      zoomToward(clampZoom(zoomRef.current + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP)),
        frac && { ...frac, clientX: e.clientX, clientY: e.clientY });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    wheelCleanupRef.current = () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Drag-to-pan with one pointer (mouse, or one finger), pinch-to-zoom with two fingers. Window
  // listeners (not pointer capture) so a plain click or tap still reaches the pin under it; a drag
  // past 4px, or any pinch, swallows the click that follows. The viewport is `touch-none`, so the
  // browser neither scrolls it nor zooms the whole page: every gesture on the map is ours.
  const handlePanStart = (e) => {
    const el = scrollElRef.current;
    if (e.button !== 0 || !el) return;
    const pointers = pointersRef.current;
    const id = e.pointerId ?? 1;
    if (pointers.size === 0) {
      // A drag released off the map has no click to swallow: never let it eat the next one.
      suppressClickRef.current = false;
      // Pressing the viewport's own scrollbar is not a drag of the map
      const onScrollbar = e.target === el && (e.nativeEvent.offsetX >= el.clientWidth || e.nativeEvent.offsetY >= el.clientHeight);
      if (onScrollbar) return;
    }
    pointers.set(id, { x: e.clientX, y: e.clientY });
    if (pointers.size === 1) {
      panRef.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false, pinch: null };
    } else if (pointers.size === 2 && panRef.current) {
      panRef.current.moved = true; // a pinch is never a tap
      panRef.current.pinch = startPinch();
      return;
    }
    if (pointers.size > 1) return; // listeners are already on the window

    const onMove = (ev) => {
      const p = panRef.current;
      if (!p) return;
      if (ev.buttons === 0 && ev.pointerType !== 'touch') { onUp(ev); return; } // released outside the window
      const pid = ev.pointerId ?? 1;
      if (!pointers.has(pid)) return;
      pointers.set(pid, { x: ev.clientX, y: ev.clientY });
      if (p.pinch) { movePinch(p.pinch); return; }
      const dx = ev.clientX - p.x;
      const dy = ev.clientY - p.y;
      if (!p.moved && Math.hypot(dx, dy) > 4) { p.moved = true; setPanning(true); }
      if (p.moved) {
        el.scrollLeft = p.left - dx;
        el.scrollTop = p.top - dy;
      }
    };
    const onUp = (ev) => {
      pointers.delete(ev?.pointerId ?? 1);
      const p = panRef.current;
      if (pointers.size > 0 && p) {
        // One finger lifted from a pinch: carry on panning from where the other one is, without a jump.
        const [rest] = pointers.values();
        Object.assign(p, { x: rest.x, y: rest.y, left: el.scrollLeft, top: el.scrollTop, pinch: null });
        return;
      }
      pointers.clear();
      if (p?.moved) suppressClickRef.current = true;
      panRef.current = null;
      setPanning(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  // The two fingers' distance and midpoint, and which point of the map sat under that midpoint.
  const pinchGeometry = () => {
    const [a, b] = pointersRef.current.values();
    return { dist: Math.hypot(b.x - a.x, b.y - a.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  };
  const mapFractionAt = (clientX, clientY) => {
    const c = canvasRef.current?.getBoundingClientRect();
    if (!c || !c.width || !c.height) return null;
    return { fx: (clientX - c.left) / c.width, fy: (clientY - c.top) / c.height };
  };
  const startPinch = () => {
    const g = pinchGeometry();
    return { dist: g.dist, zoom: zoomRef.current, frac: mapFractionAt(g.mx, g.my) };
  };
  // Zoom by how far the fingers spread, and keep the map point first under them under their midpoint,
  // so a pinch zooms where the fingers are and moving both fingers pans.
  const movePinch = (pinch) => {
    const g = pinchGeometry();
    const next = clampZoom(pinch.zoom * (g.dist / pinch.dist));
    zoomToward(next, pinch.frac && { ...pinch.frac, clientX: g.mx, clientY: g.my });
  };
  // Set the zoom; once the map has re-laid out, scroll so the anchor's map point sits at its screen point.
  const zoomToward = (next, anchor) => {
    if (anchor) pendingAnchorRef.current = anchor;
    if (next === zoomRef.current) { applyZoomAnchor(); return; }
    zoomRef.current = next;
    setZoom(next);
  };
  const applyZoomAnchor = () => {
    const a = pendingAnchorRef.current;
    pendingAnchorRef.current = null;
    const el = scrollElRef.current;
    const c = canvasRef.current?.getBoundingClientRect();
    if (!a || !el || !c) return;
    el.scrollLeft += c.left + a.fx * c.width - a.clientX;
    el.scrollTop += c.top + a.fy * c.height - a.clientY;
  };
  // The zoom a map opens at. Desktop: 100% (the map fits the box's width). Phone: a wide map at 100% is a thin
  // strip in a tall box (Robert, 2026-12-22: "on a phone that would be tiny"), so it opens filling the box's
  // HEIGHT, centred, and the player drags sideways. 100% = the canvas is the box's width minus its p-3 padding.
  const fitZoom = () => {
    const el = scrollElRef.current;
    const img = canvasRef.current?.querySelector('img');
    if (!isPhoneWidth() || !el || !img?.naturalWidth || !img?.naturalHeight) return 1;
    const pad = 24;
    const fill = (el.clientHeight - pad) / ((el.clientWidth - pad) * (img.naturalHeight / img.naturalWidth));
    return fill > 1 ? clampZoom(fill) : 1;
  };
  const resetZoom = () => {
    const el = scrollElRef.current;
    const r = el?.getBoundingClientRect();
    const anchor = r && r.width ? { fx: 0.5, fy: 0.5, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 } : null;
    zoomToward(fitZoom(), anchor);
  };

  useLayoutEffect(() => {
    zoomRef.current = zoom;
    applyZoomAnchor();
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const handlePanClickCapture = (e) => {
    if (!suppressClickRef.current) return;
    suppressClickRef.current = false;
    e.stopPropagation();
  };

  useEffect(() => {
    if (!exploring) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setExploring(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [exploring]);

  const handleMovePin = async (pin, x, y) => {
    setMovingPin(null);
    try {
      await locationService.updatePin(scope, locationId, selectedMap.id, pin.id, { x_percent: x, y_percent: y });
      await refreshPins();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to move pin');
    }
  };

  const handleMapClick = useCallback((e) => {
    setOpenPinId(null);
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    if (movingPin) {
      handleMovePin(movingPin, x, y);
      return;
    }
    if (!addingPin) return;
    setPendingPin({ x_percent: x, y_percent: y });
    setPinForm({ label: '', description: '', linked_location_id: '' });
    setShowPinDialog(true);
  }, [addingPin, movingPin]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSavePin = async () => {
    if (!pendingPin || !pinForm.label.trim()) return;
    setSavingPin(true);
    try {
      const payload = {
        ...pendingPin,
        label: pinForm.label,
        description: pinForm.description,
        linked_location_id: pinForm.linked_location_id ? parseInt(pinForm.linked_location_id) : null,
      };
      await locationService.createPin(scope, locationId, selectedMap.id, payload);
      await refreshPins();
      setShowPinDialog(false);
      setAddingPin(false);
      setPendingPin(null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to save pin');
    } finally {
      setSavingPin(false);
    }
  };

  const handleUpdatePin = async () => {
    if (!editingPin || !pinForm.label.trim()) return;
    setSavingPin(true);
    try {
      const payload = {
        label: pinForm.label,
        description: pinForm.description,
        linked_location_id: pinForm.linked_location_id ? parseInt(pinForm.linked_location_id) : null,
      };
      await locationService.updatePin(scope, locationId, selectedMap.id, editingPin.id, payload);
      await refreshPins();
      setShowPinDialog(false);
      setEditingPin(null);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update pin');
    } finally {
      setSavingPin(false);
    }
  };

  const handleDeletePin = async (pinId) => {
    if (!window.confirm('Delete this pin?')) return;
    try {
      await locationService.deletePin(scope, locationId, selectedMap.id, pinId);
      await refreshPins();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete pin');
    }
  };

  const openEditPin = (pin, e) => {
    e.stopPropagation();
    setEditingPin(pin);
    setPinForm({
      label: pin.label,
      description: pin.description || '',
      linked_location_id: pin.linked_location_id ? String(pin.linked_location_id) : '',
    });
    setShowPinDialog(true);
  };

  // What a PLAYER sees: a real player always, or the GM previewing with Player View (T3 — real players used to get
  // the GM-shaped page because these checks read only the GM's local preview toggle).
  const asPlayer = !isGm || playerView;

  // A real player only ever receives what is shared with them (maps, pins, NPCs); the GM's preview hides what is
  // shared with no one.
  const gmPreview = asPlayer && isGm;
  const visibleMaps = gmPreview ? maps.filter(m => m.is_shared) : maps;
  const visiblePins = gmPreview ? pins.filter(p => p.is_shared) : pins;
  const visibleNpcs = gmPreview
    // "Last seen here" is the NPC's whereabouts, so it needs that section shared (the server's rule for a player)
    ? locationNpcs.filter(n => n.is_shared && !(n.source === 'last_seen' && n.shared_sections && !n.shared_sections.includes('whereabouts')))
      .map(asPlayersSee)
    : locationNpcs;
  const visibleOrganizations = gmPreview ? organizations.filter(o => o.is_shared) : organizations;
  // Sections of this location the reader may see (gm/worlds/visibility.py; the GM gets all of them).
  const revealed = new Set(location?.revealed_sections ?? []);
  const shows = (section) => revealed.has(section);
  // Player editing (docs/tickets/player-legend-editing.md): a player the GM gave edit rights to — one who made the
  // location from their sheet or legend has them — edits with the GM's cards, limited to the server's
  // `editable_fields` (never GM notes, the tree, NPCs or maps). Its creator may delete it.
  const playerCanEdit = !isGm && !!location?.can_edit;
  const canEditField = (key) => isGm || (location?.editable_fields ?? []).includes(key);
  const editsAny = (keys) => keys.some(canEditField);
  const showEditCards = !asPlayer || (playerCanEdit && editing);
  const showHistory = (isGm && !playerView) || playerCanEdit;
  // The GM's own cards (not the Player View preview): every topic tab, with its editing controls.
  const gmCards = isGm && !asPlayer;
  // A section's read card shows only when it is shared with the reader and has something in it.
  const has = (...keys) => keys.some(k => location?.[k]);
  const readable = {
    details: shows('details') && has('location_type', 'status', 'description'),
    lore: shows('lore') && has('history', 'rumors', 'government', 'religion', 'economy'),
    environment: shows('environment') && has('weather', 'climate', 'terrain', 'plant_life', 'animal_life'),
    adventure: shows('adventure') && has('threats', 'available_services', 'points_of_interest'),
  };
  // Which topic tabs this reader gets: the edit card's rights while editing, otherwise whether there is anything to read.
  const tabs = {
    details: showEditCards ? editsAny(['name', 'location_type', 'status', 'description']) : readable.details,
    lore: showEditCards ? editsAny(['history']) : readable.lore,
    environment: showEditCards ? editsAny(['weather']) : readable.environment,
    adventure: showEditCards ? editsAny(['threats']) : readable.adventure,
    hierarchy: gmCards,
    npcs: gmCards || visibleNpcs.length > 0,
    organizations: gmCards || visibleOrganizations.length > 0,
    timeline: gmCards || timelineEvents.length > 0,
    sessions: gmCards ? !isWorld : sessions.length > 0,
    sharing: isGm && !playerView,
    history: showHistory,
  };
  // A tab that goes away under the reader (Player View switched on, Edit switched off) falls back to the maps.
  const activeTab = tab === 'maps' || tabs[tab] ? tab : 'maps';

  const reloadEvents = async () => setTimelineEvents(await settingsService.getEventsForLocation(scope, locationId));

  // The event list does not carry the link's own id, so it is looked up on the event.
  const handleUnlinkEvent = async (event) => {
    try {
      const links = await settingsService.getEventLocations(scope, event.id);
      const link = links.find(l => l.location_id === location.id);
      if (link) await settingsService.removeEventLocation(scope, event.id, link.id);
      await reloadEvents();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to unlink the event');
    }
  };

  const handleDeleteLocation = async () => {
    if (!window.confirm(`Delete "${location.name}"? Its history stays readable by the GM.`)) return;
    try {
      await locationService.deleteLocation(scope, locationId);
      navigate(`${scopeBasePath(scope)}/locations`);
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to delete');
    }
  };

  useEffect(() => {
    if (!scope || !visibleMaps.length) return;
    const currentVisible = visibleMaps.some(m => m.id === selectedMap?.id);
    if (!currentVisible) {
      selectMap(scope, locationId, visibleMaps[0]);
    }
  }, [asPlayer]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Topic tab helpers ──────────────────────────────────────────────────────

  const field = (key) => editForm[key] ?? '';
  const setField = (key) => (e) => setEditForm(f => ({ ...f, [key]: e.target.value }));

  if (loading) {
    return (
      <Shell embedded={embedded}>
        <div className="flex items-center justify-center h-64 gap-2 text-muted-foreground">
          <Loader2 className="w-5 h-5 animate-spin" /> Loading location…
        </div>
      </Shell>
    );
  }

  if (!location) {
    return (
      <Shell embedded={embedded}>
        <div className="p-6">
          <Button variant="ghost" onClick={() => navigate(`${scopeBasePath(scope)}/locations`)}>
            <ArrowLeft className="w-4 h-4 mr-2" /> Back to Locations
          </Button>
          <p className="text-destructive mt-4">{error || 'Location not found.'}</p>
        </div>
      </Shell>
    );
  }

  return (
    <Shell embedded={embedded}>
      <div className={embedded ? '' : 'p-6 max-w-6xl mx-auto'} data-testid={embedded ? 'top-level-location' : undefined}>
        {/* Back + header */}
        <div className="flex flex-wrap items-start gap-4 mb-6">
          {!embedded && (
            <Button variant="ghost" size="sm" onClick={() => navigate(`${scopeBasePath(scope)}/locations`)} className="mt-1 shrink-0">
              <ArrowLeft className="w-4 h-4 mr-1" /> Locations
            </Button>
          )}
          <div className="flex-1 basis-48 min-w-0">
            <h1 className="text-2xl font-bold truncate">{location.name}</h1>
            <div className="flex gap-2 mt-1 flex-wrap">
              {location.location_type && <Badge variant="secondary">{location.location_type}</Badge>}
              {location.status && <Badge variant="outline">{location.status}</Badge>}
              {!asPlayer && (location.is_shared
                ? <Badge variant="secondary" className="text-xs gap-1" data-testid="location-shared"><Eye className="w-3 h-3" /> Shared</Badge>
                : <Badge variant="outline" className="text-xs gap-1" data-testid="location-not-shared"><EyeOff className="w-3 h-3" /> Not shared</Badge>)}
            </div>
          </div>
          <div className="flex gap-2 shrink-0">
            {playerCanEdit && (
              <Button variant={editing ? 'default' : 'outline'} size="sm" onClick={() => setEditing(v => !v)}
                data-testid="location-edit-toggle">
                {editing ? <><Check className="w-4 h-4 mr-1" /> Done</> : <><Pencil className="w-4 h-4 mr-1" /> Edit</>}
              </Button>
            )}
            {!isGm && location.can_delete && !embedded && (
              <Button variant="outline" size="sm" onClick={handleDeleteLocation} data-testid="location-delete"
                className="text-destructive">
                <Trash2 className="w-4 h-4 mr-1" /> Delete
              </Button>
            )}
            {isGm && !embedded && (
              <Button
                variant={playerView ? 'default' : 'outline'}
                size="sm"
                onClick={() => setPlayerView(v => !v)}
                title="Preview what players see"
              >
                <Users className="w-4 h-4" />
              </Button>
            )}
          </div>
        </div>

        {isGm && playerView && !embedded && (
          <div className="mb-4 p-3 bg-muted rounded-md text-sm flex items-center gap-2">
            <Users className="w-4 h-4 shrink-0" />
            Previewing as player — only what is shared with someone is shown. GM notes are hidden.
          </div>
        )}

        {error && (
          <div className="mb-4 p-3 bg-destructive/10 text-destructive rounded-md text-sm flex items-center gap-2">
            <X className="w-4 h-4 shrink-0" /> {error}
            <button className="ml-auto" onClick={() => setError('')}><X className="w-3 h-3" /></button>
          </div>
        )}

        <Tabs value={activeTab} onValueChange={setTab}>
          <TabsList className="mb-4 h-auto flex-wrap justify-start">
            <TabsTrigger value="maps">Maps & Pins</TabsTrigger>
            {TOPIC_TABS.filter(([key]) => tabs[key]).map(([key, label]) => (
              <TabsTrigger key={key} value={key} data-testid={`tab-${key}`}>{label}</TabsTrigger>
            ))}
            {isGm && !playerView && <TabsTrigger value="sharing" data-testid="sharing-tab">Sharing</TabsTrigger>}
            {showHistory && <TabsTrigger value="history" data-testid="history-tab">History</TabsTrigger>}
          </TabsList>

          {/* ───── MAPS TAB ───── */}
          <TabsContent value="maps">
            {/* Phone: the thumbnails are a row above the map, which takes the full width. md and up: a
                column beside it. dvh, not vh: a phone's address bar comes and goes. */}
            <div
              data-testid="maps-layout"
              className={cn('flex flex-col md:flex-row gap-3 md:gap-4 md:min-h-[400px]', exploring ? 'md:h-[calc(100dvh-120px)]' : 'md:h-[calc(100dvh-300px)]')}
            >
              {/* Map thumbnail strip (hidden while exploring) */}
              <div
                data-testid="map-strip"
                className={cn('flex flex-row md:flex-col gap-2 shrink-0 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto pb-1 md:pb-0 md:w-48 md:pr-1', exploring && 'hidden')}
              >
                {!asPlayer && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="shrink-0 self-center md:self-auto md:w-full"
                    onClick={() => { setShowUpload(true); setUploadName(location.name); setUploadFile(null); setUploadPreview(null); setUploadFailure(''); }}
                  >
                    <Upload className="w-3 h-3 mr-1" /> Upload Map
                  </Button>
                )}
                {visibleMaps.length === 0 && (
                  <p className="text-xs text-muted-foreground md:text-center self-center md:self-auto md:pt-4 px-2">
                    {asPlayer ? 'No visible maps.' : 'No maps yet. Upload one to get started.'}
                  </p>
                )}
                {visibleMaps.map((m) => (
                  <div
                    key={m.id}
                    onClick={() => selectMap(scope, locationId, m)}
                    className={`relative group w-28 shrink-0 md:w-auto rounded-lg overflow-hidden border-2 cursor-pointer transition-colors ${
                      selectedMap?.id === m.id ? 'border-primary' : 'border-transparent hover:border-muted-foreground/30'
                    }`}
                  >
                    <img
                      src={mapImageUrl(m.image_path)}
                      alt={m.name}
                      className="w-full aspect-square object-cover"
                      onError={(e) => { e.target.style.display = 'none'; }}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent p-1.5">
                      <p className="text-white text-xs font-medium truncate">{m.name}</p>
                    </div>
                    {/* Always shown (not just on hover): maps start unshared */}
                    {!asPlayer && !m.is_shared && (
                      <span
                        data-testid={`map-hidden-badge-${m.id}`}
                        className="absolute top-1 left-1 flex items-center gap-1 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-amber-200"
                      >
                        <EyeOff className="w-3 h-3" /> Not shared
                      </span>
                    )}
                    {!asPlayer && (
                      <div className={cn('absolute top-1 right-1 flex gap-1', HOVER_REVEAL)}>
                        <button
                          onClick={(e) => handleDeleteMap(m.id, e)}
                          className="w-6 h-6 bg-black/50 rounded flex items-center justify-center hover:bg-red-600 text-white"
                          title="Delete map"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Map viewer. Phone: its own height, and no flex-1 (basis 0 in a column would override that
                  height and shrink it to its content). md: fills the row's height. */}
              <div className={cn('min-w-0 flex flex-col min-h-[360px] md:flex-1 md:min-h-0 md:h-auto', exploring ? 'h-[calc(100dvh-90px)]' : 'h-[75dvh]')}>
                {selectedMap && visibleMaps.some(m => m.id === selectedMap.id) ? (
                  <>
                    <div className="flex items-center gap-2 mb-2 flex-wrap">
                      <h3 className="font-medium text-sm truncate w-full sm:w-auto sm:flex-1">{selectedMap.name}</h3>
                      <div className="flex items-center gap-1 border rounded-md">
                        <button className="px-2 py-1 text-sm hover:bg-muted disabled:opacity-40" onClick={() => adjustZoom(-ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} title="Zoom out">
                          <ZoomOut className="w-3.5 h-3.5" />
                        </button>
                        <button className="px-2 py-0.5 text-xs font-mono min-w-[3rem] text-center hover:bg-muted" onClick={resetZoom} title="Reset zoom">
                          {Math.round(zoom * 100)}%
                        </button>
                        <button className="px-2 py-1 text-sm hover:bg-muted disabled:opacity-40" onClick={() => adjustZoom(ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} title="Zoom in">
                          <ZoomIn className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <Button
                        variant={exploring ? 'default' : 'outline'}
                        size="sm"
                        onClick={() => {
                          setExploring(x => !x);
                          if (isPhoneWidth()) requestAnimationFrame(() => resetZoom()); // the box changed height: refit
                          // Bring the enlarged viewer into view (scrollIntoView is absent in jsdom)
                          if (!exploring) requestAnimationFrame(() => scrollElRef.current?.parentElement?.scrollIntoView?.({ block: 'start', behavior: 'smooth' }));
                        }}
                        title={exploring ? 'Back to the map list (Esc)' : 'Hide the map list and make the map fill the page'}
                      >
                        {exploring ? <Minimize2 className="w-3.5 h-3.5 mr-1" /> : <Maximize2 className="w-3.5 h-3.5 mr-1" />}
                        {exploring ? 'Exit Explore' : 'Explore Map'}
                      </Button>
                      {!asPlayer && (
                        <Button variant={addingPin ? 'default' : 'outline'} size="sm" onClick={() => { setAddingPin(a => !a); setMovingPin(null); }}>
                          <MapPin className="w-3.5 h-3.5 mr-1" />
                          {addingPin ? 'Cancel' : 'Add Pin'}
                        </Button>
                      )}
                    </div>
                    {addingPin && (
                      <p className="text-xs text-primary mb-2 flex items-center gap-1">
                        <MapPin className="w-3 h-3" /> Click or tap anywhere on the map to place a pin
                      </p>
                    )}
                    {movingPin && (
                      <p className="text-xs text-amber-500 mb-2 flex items-center gap-1">
                        <Move className="w-3 h-3" /> Click or tap where you want to move &ldquo;{movingPin.label}&rdquo;
                        <button className="ml-auto text-muted-foreground hover:text-foreground" onClick={() => setMovingPin(null)}>
                          <X className="w-3 h-3" />
                        </button>
                      </p>
                    )}
                    <div
                      ref={setMapScrollEl}
                      data-testid="map-viewport"
                      data-scroll-x="pan-zoom map: a zoomed map pans inside its own box"
                      className={cn(
                        'flex-1 min-h-0 overflow-auto rounded-lg border bg-zinc-900 select-none touch-none',
                        addingPin || movingPin ? 'cursor-crosshair' : panning ? 'cursor-grabbing' : 'cursor-grab',
                      )}
                      onPointerDown={handlePanStart}
                      onClickCapture={handlePanClickCapture}
                    >
                      {/* shrink-0: as a flex item the map would otherwise be squeezed back to 100% at any zoom.
                          m-auto (not justify-center) centers while it fits and lets it overflow to the
                          right/bottom when zoomed, so every edge stays reachable by scrolling. */}
                      <div className="min-h-full flex p-3">
                        <div ref={canvasRef} data-testid="map-canvas" className="relative shrink-0 m-auto" style={{ width: `${zoom * 100}%`, minWidth: '200px' }} onClick={handleMapClick}>
                          <img src={mapImageUrl(selectedMap.image_path)} alt={selectedMap.name} className="w-full h-auto block select-none" draggable={false} onLoad={resetZoom} />
                          {visiblePins.map((pin) => {
                            const linkedLoc = allLocations.find(l => l.id === pin.linked_location_id);
                            const isOpen = openPinId === pin.id;
                            return (
                              <div
                                key={pin.id}
                                className="absolute"
                                style={{ left: `${pin.x_percent}%`, top: `${pin.y_percent}%`, transform: 'translate(-50%, -100%)', zIndex: isOpen ? 20 : 10 }}
                                onClick={(e) => { e.stopPropagation(); setOpenPinId(isOpen ? null : pin.id); }}
                              >
                                <div className="relative flex flex-col items-center cursor-pointer">
                                  <div className={`text-xs px-1.5 py-0.5 rounded whitespace-nowrap max-w-[140px] truncate mb-0.5 shadow-md flex items-center gap-1 transition-opacity ${
                                    linkedLoc ? 'bg-blue-600 text-white' : 'bg-primary text-primary-foreground'
                                  } ${isOpen ? 'opacity-100' : 'opacity-80 hover:opacity-100'}`}>
                                    {linkedLoc && <Link className="w-2.5 h-2.5 shrink-0" />}
                                    {pin.label}
                                  </div>
                                  <MapPin className={`w-5 h-5 drop-shadow-md ${linkedLoc ? 'text-blue-500' : 'text-primary'}`} />
                                </div>
                                {isOpen && (
                                  <div data-testid={`pin-popup-${pin.id}`} className={cn('absolute bottom-full mb-1 z-20', pinPopupAlign(pin.x_percent))} onClick={(e) => e.stopPropagation()}>
                                    <div className="bg-popover border rounded-md shadow-lg p-2.5 w-[min(16rem,calc(100vw-3rem))] min-w-[190px]">
                                      <div className="flex items-start justify-between gap-2 mb-1">
                                        <p className="font-medium text-xs">{pin.label}</p>
                                        <button onClick={() => setOpenPinId(null)} aria-label="Close" className="text-muted-foreground hover:text-foreground shrink-0 -mt-0.5 pointer-coarse:p-1.5 pointer-coarse:-m-1.5">
                                          <X className="w-3.5 h-3.5" />
                                        </button>
                                      </div>
                                      {pin.description && <p className="text-xs text-muted-foreground mb-2">{pin.description}</p>}
                                      {linkedLoc && (
                                        <button onClick={() => navigate(`${scopeBasePath(scope)}/locations/${linkedLoc.id}`)} className="w-full flex items-center gap-1 text-xs py-1 pointer-coarse:py-2 px-2 rounded bg-blue-600/10 text-blue-600 hover:bg-blue-600/20 mb-1">
                                          <ExternalLink className="w-3 h-3" /> Go to {linkedLoc.name}
                                        </button>
                                      )}
                                      {!asPlayer && (
                                        <div className="flex gap-1 mt-1">
                                          <button onClick={(e) => openEditPin(pin, e)} className="flex-1 flex items-center justify-center gap-1 text-xs py-1 pointer-coarse:py-2 rounded border hover:bg-muted">
                                            <Pencil className="w-3 h-3" /> Edit
                                          </button>
                                          <button onClick={(e) => { e.stopPropagation(); setMovingPin(pin); setAddingPin(false); setOpenPinId(null); }} className="flex-1 flex items-center justify-center gap-1 text-xs py-1 pointer-coarse:py-2 rounded border hover:bg-muted">
                                            <Move className="w-3 h-3" /> Move
                                          </button>
                                          <button onClick={(e) => { e.stopPropagation(); handleDeletePin(pin.id); }} className="flex-1 flex items-center justify-center gap-1 text-xs py-1 pointer-coarse:py-2 rounded border hover:bg-destructive hover:text-destructive-foreground">
                                            <Trash2 className="w-3 h-3" /> Delete
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    {visiblePins.length > 0 && (
                      <div className="mt-2 flex gap-2 flex-wrap">
                        {visiblePins.map(pin => (
                          <Badge key={pin.id} variant="secondary" className="text-xs gap-1">
                            <MapPin className="w-3 h-3" /> {pin.label}
                            {pin.linked_location_id && <Link className="w-3 h-3 text-blue-500" />}
                          </Badge>
                        ))}
                      </div>
                    )}
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center rounded-lg border border-dashed bg-zinc-900/30">
                    <Map className="w-12 h-12 text-muted-foreground mb-3" />
                    {asPlayer ? (
                      <>
                        <p className="text-muted-foreground text-sm">No maps are shared with you yet.</p>
                        {isGm && <p className="text-muted-foreground text-xs mt-1">Toggle off player view and share a map from this location's Sharing tab.</p>}
                      </>
                    ) : (
                      <>
                        <p className="text-muted-foreground text-sm">No map selected</p>
                        {isGm && (
                          <Button variant="outline" size="sm" className="mt-3" onClick={() => { setShowUpload(true); setUploadName(location.name); setUploadFile(null); setUploadPreview(null); setUploadFailure(''); }}>
                            <Upload className="w-3.5 h-3.5 mr-1" /> Upload First Map
                          </Button>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            </div>
          </TabsContent>

            {/* ───── ONE SHORT TAB PER TOPIC (Robert, 2026-12-15: more short pages, not one long Info page). A tab shows
                 only when it has something for this reader; each holds the read card, or the edit card while editing. ───── */}
            {tabs.details && (
              <TabsContent value="details">
                {showEditCards ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {editsAny(['name', 'location_type', 'status', 'description']) && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><LandPlot className="w-4 h-4" /> Details</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1">
                        <Label>Name</Label>
                        <Input value={field('name')} onChange={setField('name')} />
                      </div>
                      {canEditField('location_type') && (
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Type</Label>
                          <Input placeholder="e.g. City, Dungeon, Region" value={field('location_type')} onChange={setField('location_type')} />
                        </div>
                        <div className="space-y-1">
                          <Label>Status</Label>
                          <Input placeholder="e.g. Active, Ruined, Hidden" value={field('status')} onChange={setField('status')} />
                        </div>
                      </div>
                      )}
                      {canEditField('description') && (
                      <div className="space-y-1">
                        <Label>Description <span className="text-muted-foreground font-normal">(shared with the Details section)</span></Label>
                        <Textarea placeholder="What players see about this location…" rows={4} value={field('description')} onChange={setField('description')} />
                      </div>
                      )}
                      <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(EMPTY_EDIT_FORM(location))} />
                    </CardContent>
                  </Card>
                  )}
                  {isGm && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Shield className="w-4 h-4" /> GM Notes
                        <Badge variant="outline" className="text-xs ml-auto">Private</Badge>
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <Textarea placeholder="Private notes only you can see…" rows={8} value={field('gm_notes')} onChange={setField('gm_notes')} />
                      <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(f => ({ ...f, gm_notes: location.gm_notes || '' }))} />
                    </CardContent>
                  </Card>
                  )}
                  </div>
                ) : (
                  <>
                {/* Details — each card shows only when its section is shared and it has data */}
                {readable.details && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><LandPlot className="w-4 h-4" /> Details</CardTitle></CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <div className="grid grid-cols-2 gap-4">
                        <PlayerField label="Type" value={location.location_type} />
                        <PlayerField label="Status" value={location.status} />
                      </div>
                      <PlayerField label="Description" value={location.description} />
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.lore && (
              <TabsContent value="lore">
                {showEditCards ? (
                  <>
                  {editsAny(['history']) && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><BookOpen className="w-4 h-4" /> Lore & Culture</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1">
                        <Label>History</Label>
                        <Textarea placeholder="The location's backstory and lore…" rows={3} value={field('history')} onChange={setField('history')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Rumors & Legends</Label>
                        <Textarea placeholder="Things players might hear about this place…" rows={3} value={field('rumors')} onChange={setField('rumors')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Government</Label>
                        <Textarea placeholder="Who rules, political structure…" rows={2} value={field('government')} onChange={setField('government')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Religion</Label>
                        <Textarea placeholder="Dominant deities, temples, cults…" rows={2} value={field('religion')} onChange={setField('religion')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Economy</Label>
                        <Textarea placeholder="Trade goods, wealth level, what's bought/sold…" rows={2} value={field('economy')} onChange={setField('economy')} />
                      </div>
                      <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(f => ({ ...f, history: location.history || '', rumors: location.rumors || '', government: location.government || '', religion: location.religion || '', economy: location.economy || '' }))} />
                    </CardContent>
                  </Card>
                  )}
                  </>
                ) : (
                  <>
                {/* Lore & Culture */}
                {readable.lore && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><BookOpen className="w-4 h-4" /> Lore & Culture</CardTitle></CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <PlayerField label="History" value={location.history} />
                      <PlayerField label="Rumors & Legends" value={location.rumors} />
                      <PlayerField label="Government" value={location.government} />
                      <PlayerField label="Religion" value={location.religion} />
                      <PlayerField label="Economy" value={location.economy} />
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.environment && (
              <TabsContent value="environment">
                {showEditCards ? (
                  <>
                  {editsAny(['weather']) && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Wind className="w-4 h-4" /> Environment</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <Label>Weather</Label>
                          <Textarea placeholder="Current weather conditions…" rows={2} value={field('weather')} onChange={setField('weather')} />
                        </div>
                        <div className="space-y-1">
                          <Label>Climate</Label>
                          <Textarea placeholder="Permanent climate type…" rows={2} value={field('climate')} onChange={setField('climate')} />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label>Terrain</Label>
                        <Textarea placeholder="Forest, mountain, swamp, urban…" rows={2} value={field('terrain')} onChange={setField('terrain')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Plant Life</Label>
                        <Textarea placeholder="Notable flora…" rows={2} value={field('plant_life')} onChange={setField('plant_life')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Animal Life</Label>
                        <Textarea placeholder="Notable fauna…" rows={2} value={field('animal_life')} onChange={setField('animal_life')} />
                      </div>
                      <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(f => ({ ...f, weather: location.weather || '', climate: location.climate || '', terrain: location.terrain || '', plant_life: location.plant_life || '', animal_life: location.animal_life || '' }))} />
                    </CardContent>
                  </Card>
                  )}
                  </>
                ) : (
                  <>
                {/* Environment */}
                {readable.environment && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Wind className="w-4 h-4" /> Environment</CardTitle></CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <div className="grid grid-cols-2 gap-4">
                        <PlayerField label="Weather" value={location.weather} />
                        <PlayerField label="Climate" value={location.climate} />
                        <PlayerField label="Terrain" value={location.terrain} />
                      </div>
                      <PlayerField label="Plant Life" value={location.plant_life} />
                      <PlayerField label="Animal Life" value={location.animal_life} />
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.adventure && (
              <TabsContent value="adventure">
                {showEditCards ? (
                  <>
                  {editsAny(['threats']) && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Sword className="w-4 h-4" /> Adventure</CardTitle></CardHeader>
                    <CardContent className="space-y-4">
                      <div className="space-y-1">
                        <Label>Threats & Hazards</Label>
                        <Textarea placeholder="Hostile factions, dangerous creatures, traps…" rows={3} value={field('threats')} onChange={setField('threats')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Available Services</Label>
                        <Textarea placeholder="Inns, blacksmiths, healers, temples…" rows={3} value={field('available_services')} onChange={setField('available_services')} />
                      </div>
                      <div className="space-y-1">
                        <Label>Points of Interest</Label>
                        <Textarea placeholder="Named sub-locations worth noting…" rows={3} value={field('points_of_interest')} onChange={setField('points_of_interest')} />
                      </div>
                      <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(f => ({ ...f, threats: location.threats || '', available_services: location.available_services || '', points_of_interest: location.points_of_interest || '' }))} />
                    </CardContent>
                  </Card>
                  )}
                  </>
                ) : (
                  <>
                {/* Adventure */}
                {readable.adventure && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Sword className="w-4 h-4" /> Adventure</CardTitle></CardHeader>
                    <CardContent className="space-y-4 text-sm">
                      <PlayerField label="Threats & Hazards" value={location.threats} />
                      <PlayerField label="Available Services" value={location.available_services} />
                      <PlayerField label="Points of Interest" value={location.points_of_interest} />
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.hierarchy && (
              <TabsContent value="hierarchy">
                {(() => {
                  const locMap = Object.fromEntries(allLocations.map(l => [l.id, l]));
                  const childrenByParent = allLocations.filter(l => l.parent_location_id === parseInt(locationId));
                  const childrenByPin = locationListItem ? pinPlacedChildren(locationListItem, locMap) : [];

                  const setHierarchyField = (key, value, clearKeys = []) => {
                    setEditForm(f => {
                      const next = { ...f, [key]: value };
                      for (const k of clearKeys) next[k] = k === 'parent_location_id' ? null : false;
                      return next;
                    });
                  };

                  return (
                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base flex items-center gap-2">
                          <GitBranch className="w-4 h-4" /> Hierarchy
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-5">
                        {/* Top Level */}
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            id="hier-toplevel"
                            className="w-4 h-4 mt-0.5"
                            checked={editForm.is_top_level || false}
                            onChange={(e) => setHierarchyField('is_top_level', e.target.checked, e.target.checked ? ['parent_location_id', 'is_unknown'] : [])}
                          />
                          <div>
                            <Label htmlFor="hier-toplevel" className="cursor-pointer font-medium">Set as Top-Level Location</Label>
                            <p className="text-xs text-muted-foreground mt-0.5">Makes this the root of the world hierarchy. Only one location can be top-level per world.</p>
                          </div>
                        </div>

                        {/* Parent Location */}
                        <div className={`space-y-1.5 ${editForm.is_top_level ? 'opacity-40 pointer-events-none' : ''}`}>
                          <Label>Parent Location</Label>
                          <select
                            className="w-full border rounded-md px-3 py-2 text-sm bg-background"
                            value={editForm.parent_location_id ?? ''}
                            disabled={editForm.is_top_level || false}
                            onChange={(e) => setHierarchyField('parent_location_id', e.target.value ? parseInt(e.target.value) : null, e.target.value ? ['is_top_level', 'is_unknown'] : [])}
                          >
                            <option value="">— No parent —</option>
                            {allLocations
                              .filter(l => !l.is_unknown)
                              .sort((a, b) => a.name.localeCompare(b.name))
                              .map(l => (
                                <option key={l.id} value={l.id}>{l.name}</option>
                              ))}
                          </select>
                        </div>

                        {/* Unknown */}
                        <div className={`flex items-start gap-3 ${editForm.is_top_level ? 'opacity-40 pointer-events-none' : ''}`}>
                          <input
                            type="checkbox"
                            id="hier-unknown"
                            className="w-4 h-4 mt-0.5"
                            checked={editForm.is_unknown || false}
                            disabled={editForm.is_top_level || false}
                            onChange={(e) => setHierarchyField('is_unknown', e.target.checked, e.target.checked ? ['parent_location_id', 'is_top_level'] : [])}
                          />
                          <div>
                            <Label htmlFor="hier-unknown" className="cursor-pointer font-medium">Mark as Unknown Location</Label>
                            <p className="text-xs text-muted-foreground mt-0.5">Players see this location but don't know where it fits geographically.</p>
                          </div>
                        </div>

                        <SaveResetButtons onSave={handleSaveEdit} saving={saving} onReset={() => setEditForm(f => ({
                          ...f,
                          parent_location_id: location.parent_location_id ?? null,
                          is_top_level: location.is_top_level ?? false,
                          is_unknown: location.is_unknown ?? false,
                        }))} />

                        {/* Child locations (read-only) */}
                        {(childrenByParent.length > 0 || childrenByPin.length > 0) && (
                          <div className="pt-2 border-t">
                            <p className="text-xs font-medium text-muted-foreground mb-2">Child Locations</p>
                            <div className="space-y-1">
                              {childrenByParent.map(child => (
                                <div key={child.id} className="flex items-center gap-2 text-sm py-1 px-2 rounded hover:bg-muted cursor-pointer" onClick={() => navigate(`${scopeBasePath(scope)}/locations/${child.id}`)}>
                                  <Link className="w-3 h-3 text-muted-foreground shrink-0" />
                                  <span className="flex-1 truncate">{child.name}</span>
                                  <span className="text-xs text-muted-foreground">manually set</span>
                                </div>
                              ))}
                              {childrenByPin.map(child => (
                                <div key={child.id} className="flex items-center gap-2 text-sm py-1 px-2 rounded hover:bg-muted cursor-pointer" onClick={() => navigate(`${scopeBasePath(scope)}/locations/${child.id}`)}>
                                  <MapPin className="w-3 h-3 text-muted-foreground shrink-0" />
                                  <span className="flex-1 truncate">{child.name}</span>
                                  <span className="text-xs text-muted-foreground">via map pin</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })()}
              </TabsContent>
            )}
            {tabs.npcs && (
              <TabsContent value="npcs">
                {gmCards ? (
                  <>
                {/* Row 5: Important NPCs — GM view */}
                <Card>
                  <CardHeader>
                    <div className="flex items-center justify-between">
                      <CardTitle className="text-base flex items-center gap-2"><UserCircle className="w-4 h-4" /> Important NPCs</CardTitle>
                      <Button size="sm" variant="outline" onClick={handleOpenAddNpc}>
                        <Plus className="w-3.5 h-3.5 mr-1" /> Add NPC
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent>
                    {locationNpcs.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No NPCs linked to this location yet.</p>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {locationNpcs.map(npc => {
                          const imgUrl = mapNpcImageUrl(npc.image_path);
                          return (
                            <div
                              key={npc.id}
                              className="border rounded-md overflow-hidden cursor-pointer hover:bg-muted/50 transition-colors"
                              onClick={() => navigate(`${scopeBasePath(scope)}/npcs/${npc.npc_id}`)}
                            >
                              <div className="flex items-stretch gap-0">
                                {imgUrl && (
                                  <div className="w-16 shrink-0 bg-muted">
                                    <img src={imgUrl} alt={npc.name} className="w-full h-full object-cover" />
                                  </div>
                                )}
                                <div className="p-3 space-y-1 min-w-0 flex-1">
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="font-medium text-sm">{npc.name}</p>
                                      <p className="text-xs text-muted-foreground">{npc.race}{npc.occupation ? ` · ${npc.occupation}` : ''}</p>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      {!npc.is_shared && (
                                        <Badge variant="outline" className="text-xs gap-1"><EyeOff className="w-3 h-3" /> Not shared</Badge>
                                      )}
                                      <button
                                        onClick={(e) => { e.stopPropagation(); handleRemoveNpc(npc.id); }}
                                        className="text-muted-foreground hover:text-destructive"
                                        title="Remove NPC"
                                      >
                                        <X className="w-4 h-4" />
                                      </button>
                                    </div>
                                  </div>
                                  {npc.description && <p className="text-xs text-primary/80 italic">{npc.description}</p>}
                                  {npc.summary && <p className="text-xs text-muted-foreground">{npc.summary}</p>}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
                  </>
                ) : (
                  <>
                {/* Important NPCs — player view */}
                {visibleNpcs.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><UserCircle className="w-4 h-4" /> Important NPCs</CardTitle></CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {visibleNpcs.map(npc => {
                          const imgUrl = mapNpcImageUrl(npc.image_path);
                          return (
                            <div
                              key={npc.id}
                              className="border rounded-md overflow-hidden cursor-pointer hover:bg-muted/50 transition-colors"
                              onClick={() => navigate(`${scopeBasePath(scope)}/npcs/${npc.npc_id}`)}
                            >
                              <div className="flex items-stretch gap-0">
                                {imgUrl && (
                                  <div className="w-16 shrink-0 bg-muted">
                                    <img src={imgUrl} alt={npc.name} className="w-full h-full object-cover" />
                                  </div>
                                )}
                                <div className="p-3 space-y-1 min-w-0">
                                  <p className="font-medium text-sm">{npc.name}</p>
                                  <p className="text-xs text-muted-foreground">{npc.race}{npc.occupation ? ` · ${npc.occupation}` : ''}</p>
                                  {npc.description && <p className="text-xs text-primary/80 italic">{npc.description}</p>}
                                  {npc.summary && <p className="text-xs text-muted-foreground">{npc.summary}</p>}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.organizations && (
              <TabsContent value="organizations">
                <OrganizationLinks contentType="location" contentId={location.id} rows={visibleOrganizations}
                  onChange={setOrganizations} canManage={gmCards} />
              </TabsContent>
            )}
            {tabs.timeline && (
              <TabsContent value="timeline">
                {gmCards ? (
                  <>
                {/* Row 6: Timeline Events — GM view */}
                <Card>
                  <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock className="w-4 h-4" /> Timeline Events</CardTitle></CardHeader>
                  <CardContent>
                    {timelineEvents.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No timeline events linked to this location.</p>
                    ) : (
                      <div className="space-y-2">
                        {timelineEvents.map(ev => (
                          <div key={ev.id} className="text-sm space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-medium">{ev.title}</p>
                              {ev.is_shared === false && (
                                <Badge variant="outline" className="text-xs gap-1 shrink-0"><EyeOff className="w-3 h-3" /> Not shared</Badge>
                              )}
                              <Button size="icon" variant="ghost" className="h-6 w-6 ml-auto shrink-0 hover:text-destructive"
                                aria-label={`Unlink ${ev.title}`} title="Remove the link" onClick={() => handleUnlinkEvent(ev)}>
                                <X className="w-3 h-3" />
                              </Button>
                            </div>
                            {ev.era_dates.length > 0 ? (
                              <p className="text-xs text-muted-foreground">
                                {dateQualifierPrefix(ev.date_qualifier)}
                                {ev.era_dates.map((d, i) => (
                                  <span key={d.era_id}>{i > 0 && ' · '}{d.year} {d.abbreviation}</span>
                                ))}
                              </p>
                            ) : (
                              <p className="text-xs text-muted-foreground italic">Unknown date</p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                    <LinkEventForm scope={scope} locationId={locationId} linkedIds={timelineEvents.map(e => e.id)}
                      onLinked={reloadEvents} />
                  </CardContent>
                </Card>
                  </>
                ) : (
                  <>
                {/* Timeline Events — player view */}
                {timelineEvents.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Clock className="w-4 h-4" /> Timeline Events</CardTitle></CardHeader>
                    <CardContent>
                      <div className="space-y-2">
                        {timelineEvents.map(ev => (
                          <div key={ev.id} className="text-sm space-y-0.5">
                            <p className="font-medium">{ev.title}</p>
                            {ev.era_dates.length > 0 ? (
                              <p className="text-xs text-muted-foreground">
                                {dateQualifierPrefix(ev.date_qualifier)}
                                {ev.era_dates.map((d, i) => (
                                  <span key={d.era_id}>{i > 0 && ' · '}{d.year} {d.abbreviation}</span>
                                ))}
                              </p>
                            ) : (
                              <p className="text-xs text-muted-foreground italic">Unknown date</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}
            {tabs.sessions && (
              <TabsContent value="sessions">
                {gmCards ? (
                  <>
                {/* Row 7: Sessions — GM view (a campaign's; hidden when building the world on its own) */}
                <Card className={isWorld ? 'hidden' : undefined}>
                  <CardHeader><CardTitle className="text-base flex items-center gap-2"><Scroll className="w-4 h-4" /> Sessions</CardTitle></CardHeader>
                  <CardContent>
                    {sessions.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No session notes linked to this location.</p>
                    ) : (
                      <div className="space-y-1">
                        {sessions.map(s => (
                          <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                            <button
                              className="text-left hover:underline font-medium"
                              onClick={() => navigate(`${scopeBasePath(scope)}/sessions/${s.id}`)}
                            >
                              {s.session_number != null ? `#${s.session_number} — ` : ''}{s.title}
                            </button>
                            <div className="flex items-center gap-2 shrink-0">
                              {s.real_world_date && (
                                <span className="text-xs text-muted-foreground">{s.real_world_date}</span>
                              )}
                              {s.is_shared === false && (
                                <Badge variant="outline" className="text-xs gap-1"><EyeOff className="w-3 h-3" /> Not shared</Badge>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </CardContent>
                </Card>
                  </>
                ) : (
                  <>
                {/* Sessions — player view */}
                {sessions.length > 0 && (
                  <Card>
                    <CardHeader><CardTitle className="text-base flex items-center gap-2"><Scroll className="w-4 h-4" /> Sessions</CardTitle></CardHeader>
                    <CardContent>
                      <div className="space-y-1">
                        {sessions.map(s => (
                          <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                            <button
                              className="text-left hover:underline font-medium"
                              onClick={() => navigate(`${scopeBasePath(scope)}/sessions/${s.id}`)}
                            >
                              {s.session_number != null ? `#${s.session_number} — ` : ''}{s.title}
                            </button>
                            {s.real_world_date && (
                              <span className="text-xs text-muted-foreground shrink-0">{s.real_world_date}</span>
                            )}
                          </div>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                )}
                  </>
                )}
              </TabsContent>
            )}

          {/* ───── SHARING TAB (GM only): the "Shared with" picker ───── */}
          {isGm && !playerView && (
            <TabsContent value="sharing">
              <RevealControl
                worldId={location.world_id}
                contentType="location"
                contentId={location.id}
                label="this location"
                onSharedChange={(shared, sections) => setLocation(l => ({ ...l, is_shared: shared, shared_sections: sections }))}
                childPieces={maps.map(m => ({ contentType: 'map', contentId: m.id, label: `Map: ${m.name}` }))}
                onChildSharedChange={(child, shared) => handleMapSharedChange(child.contentId, shared)}
              />
              <p className="text-xs text-muted-foreground mt-3">
                Each map is a chip on the row, and starts unshared. Pins are shared one by one from a pin&apos;s Edit
                dialog; a player sees a pin only while they can see its map.
              </p>
            </TabsContent>
          )}

          {/* ───── HISTORY TAB: the GM, and a player who can edit it ───── */}
          {showHistory && (
            <TabsContent value="history">
              <RevisionHistory
                worldId={location.world_id}
                contentType="location"
                contentId={location.id}
                isGm={isGm}
                formatField={(key, value) => {
                  if (key === 'parent_location_id') return allLocations.find(l => l.id === value)?.name;
                  return undefined;
                }}
                onRestored={async () => {
                  const fresh = await locationService.getLocation(scope, locationId);
                  setLocation(fresh);
                  setEditForm(EMPTY_EDIT_FORM(fresh));
                }}
              />
            </TabsContent>
          )}
        </Tabs>
      </div>

      {/* ───── UPLOAD MAP DIALOG ───── */}
      <Dialog open={showUpload} onOpenChange={(open) => { setShowUpload(open); if (!open) { setUploadError(''); setUploadFailure(''); } }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Map</DialogTitle>
            <p className="text-xs text-muted-foreground" data-testid="upload-starts-hidden">
              New maps start unshared. Share them from this location&apos;s Sharing tab.
            </p>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Map Name</Label>
              <Input placeholder="e.g. City Overview, Dungeon Level 1" value={uploadName} onChange={(e) => setUploadName(e.target.value)} />
            </div>
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${uploadError ? 'border-destructive bg-destructive/5' : 'hover:border-primary'}`}
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadPreview ? (
                <img src={uploadPreview} alt="Preview" className="max-h-48 mx-auto rounded object-contain" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-muted-foreground">
                  <Upload className="w-8 h-8" />
                  <p className="text-sm">Click to select an image</p>
                  <p className="text-xs">JPEG, PNG, WebP — max {MAX_UPLOAD_MB} MB</p>
                </div>
              )}
              <input ref={fileInputRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={handleFileChange} />
            </div>
            {uploadError && <p className="text-sm text-destructive flex items-center gap-1.5"><X className="w-4 h-4 shrink-0" /> {uploadError}</p>}
            {uploadFailure && (
              <p className="text-sm text-destructive flex items-center gap-1.5" data-testid="upload-failure">
                <X className="w-4 h-4 shrink-0" /> {uploadFailure}
              </p>
            )}
            {uploadFile && !uploadError && <p className="text-xs text-muted-foreground truncate">{uploadFile.name} ({(uploadFile.size / 1024 / 1024).toFixed(1)} MB)</p>}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowUpload(false)}>Cancel</Button>
            <Button onClick={handleUploadMap} disabled={uploading || !uploadFile || !uploadName.trim() || !!uploadError}>
              {uploading ? <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Uploading…</> : <><Upload className="w-4 h-4 mr-2" /> Upload</>}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ───── PIN DIALOG ───── */}
      <Dialog open={showPinDialog} onOpenChange={(open) => {
        setShowPinDialog(open);
        if (!open) { setEditingPin(null); setPendingPin(null); setShowNewLocInPin(false); setNewLocForm({ name: '', location_type: '', status: '' }); }
      }}>
        <DialogContent className={editingPin ? "sm:max-w-md max-h-[90vh] overflow-y-auto" : "sm:max-w-sm"}>
          <DialogHeader>
            <DialogTitle>{editingPin ? 'Edit Pin' : 'New Pin'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Label *</Label>
              <Input placeholder="e.g. Tavern, Boss Room, Hidden Door" value={pinForm.label} onChange={(e) => setPinForm(f => ({ ...f, label: e.target.value }))} autoFocus />
            </div>
            <div className="space-y-1.5">
              <Label>Description</Label>
              <Textarea placeholder="Details about this pin…" rows={3} value={pinForm.description} onChange={(e) => setPinForm(f => ({ ...f, description: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label>Link to Location</Label>
                <button type="button" className="text-xs text-primary hover:underline flex items-center gap-1" onClick={() => { setShowNewLocInPin(v => !v); setNewLocForm({ name: '', location_type: '', status: '' }); }}>
                  <Plus className="w-3 h-3" />
                  {showNewLocInPin ? 'Cancel' : 'New location'}
                </button>
              </div>
              {showNewLocInPin ? (
                <div className="border rounded-md p-3 space-y-2 bg-muted/40">
                  <p className="text-xs font-medium text-muted-foreground">Create &amp; link a new location</p>
                  <Input placeholder="Location name *" value={newLocForm.name} onChange={(e) => setNewLocForm(f => ({ ...f, name: e.target.value }))} autoFocus />
                  <div className="grid grid-cols-2 gap-2">
                    <Input placeholder="Type (e.g. City)" value={newLocForm.location_type} onChange={(e) => setNewLocForm(f => ({ ...f, location_type: e.target.value }))} />
                    <Input placeholder="Status (e.g. Active)" value={newLocForm.status} onChange={(e) => setNewLocForm(f => ({ ...f, status: e.target.value }))} />
                  </div>
                  <Button size="sm" className="w-full" onClick={handleCreateLocInPin} disabled={creatingLoc || !newLocForm.name.trim()}>
                    {creatingLoc ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1" />}
                    {creatingLoc ? 'Creating…' : 'Create & Link'}
                  </Button>
                </div>
              ) : (
                <select className="w-full border rounded-md px-3 py-2 text-sm bg-background" value={pinForm.linked_location_id} onChange={(e) => setPinForm(f => ({ ...f, linked_location_id: e.target.value }))}>
                  <option value="">— None —</option>
                  {allLocations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                </select>
              )}
              <p className="text-xs text-muted-foreground">Players can click this pin to jump to that location.</p>
            </div>
            {editingPin && selectedMap ? (
              <RevealControl
                worldId={location.world_id}
                contentType="pin"
                contentId={editingPin.id}
                label="this pin"
                onSharedChange={shared => handlePinSharedChange(editingPin.id, shared)}
              />
            ) : (
              <p className="text-xs text-muted-foreground" data-testid="pin-starts-unshared">
                New pins start unshared. Edit the pin after placing it to share it.
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => { setShowPinDialog(false); setEditingPin(null); setPendingPin(null); }}>Cancel</Button>
            <Button onClick={editingPin ? handleUpdatePin : handleSavePin} disabled={savingPin || !pinForm.label.trim()}>
              {savingPin ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
              {editingPin ? 'Save Changes' : 'Add Pin'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


      {/* ───── ADD NPC DIALOG ───── */}
      <Dialog open={showAddNpc} onOpenChange={(open) => { setShowAddNpc(open); if (!open) setNpcForm({ npc_id: '', description: '' }); }}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Add NPC to Location</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>NPC *</Label>
              {loadingNpcs ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm py-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading NPCs…
                </div>
              ) : campaignNpcs.length === 0 ? (
                <p className="text-sm text-muted-foreground py-2">No unlinked NPCs available. Create some NPCs first.</p>
              ) : (
                <select className="w-full border rounded-md px-3 py-2 text-sm bg-background" value={npcForm.npc_id} onChange={(e) => setNpcForm(f => ({ ...f, npc_id: e.target.value }))}>
                  <option value="">— Select an NPC —</option>
                  {campaignNpcs.map(npc => (
                    <option key={npc.id} value={npc.id}>{npc.name} ({npc.race}{npc.occupation ? `, ${npc.occupation}` : ''})</option>
                  ))}
                </select>
              )}
            </div>
            <div className="space-y-1.5">
              <Label>Role at this location <span className="text-muted-foreground font-normal">(optional)</span></Label>
              <Textarea placeholder="e.g. Guards the east gate, Runs the local tavern…" rows={2} value={npcForm.description} onChange={(e) => setNpcForm(f => ({ ...f, description: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddNpc(false)}>Cancel</Button>
            <Button onClick={handleAddNpc} disabled={addingNpc || !npcForm.npc_id}>
              {addingNpc ? <Loader2 className="w-4 h-4 animate-spin mr-1" /> : <Plus className="w-4 h-4 mr-1" />}
              {addingNpc ? 'Adding…' : 'Add NPC'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Shell>
  );
}
