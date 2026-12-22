import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Clock, Link2, MapPin, Pencil, Plus, User, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import anchorService from '@/shared/anchorService';
import { useContentScope } from '@/shared/contentScope';
import locationService from '@/locations/locationService';
import npcService from '@/npcs/npcService';
import settingsService from '@/settings/settingsService';
import SearchSelect, { eventDateHint } from '@/shared/components/SearchSelect';

/**
 * What each content type needs from the block — DATA, so a type (locations, events, NPCs) is a row here
 * plus its backend `anchors.CREATABLE` / `ANCHORS` rows, never a second block.
 *   quickFields: what a quick create asks for (the rest is filled in on the piece's own page). A field is text unless
 *     it says `type: 'number'` or `type: 'select'` (its choices come from loadOptions, by key).
 *   loadCandidates(scope): what the reader can see of the type, for "Link existing" and "Do you mean …?".
 *   loadOptions(scope, isGm): optional — { [fieldKey]: [{ value, label }] } for the select fields.
 *   blockedReason(options, isGm): optional — why nothing can be created right now (shown instead of Create new).
 *   article: optional — 'an' where 'a' reads wrong ("Choose an NPC").
 *   hint(candidate): optional — the dimmed text beside it in the Link existing search (an event's date).
 */
export const LINKED_TYPES = {
  location: {
    title: 'Locations',
    singular: 'location',
    icon: MapPin,
    quickFields: [{ key: 'name', label: 'Name', placeholder: 'e.g. Millhaven' }],
    nameField: 'name',
    hint: (c) => c.location_type || undefined,
    linkPlaceholder: 'e.g. Born here',
    pagePath: (basePath, id) => `${basePath}/locations/${id}`,
    loadCandidates: (scope) => locationService.getLocations(scope),
  },
  // An event is made dated ("born, 12 AR"). A player sees only the eras shared with them (the server filters the
  // calendar), and dates an event only in one of those — with none, there is a note instead of Create new.
  timeline_event: {
    title: 'Timeline Events',
    singular: 'event',
    icon: Clock,
    quickFields: [
      { key: 'title', label: 'Title', placeholder: 'e.g. Born' },
      { key: 'era_id', label: 'Era', type: 'select' },
      { key: 'year', label: 'Year', type: 'number', placeholder: 'e.g. 12' },
    ],
    nameField: 'title',
    hint: eventDateHint,
    linkPlaceholder: "e.g. Character's birth",
    pagePath: (basePath, id) => `${basePath}/timeline?event=${id}`,
    loadCandidates: (scope) => settingsService.getEvents(scope),
    loadOptions: async (scope) => {
      const calendar = await settingsService.getCalendar(scope).catch(() => null);
      return { era_id: (calendar?.eras ?? []).map(e => ({ value: String(e.id), label: `${e.name} (${e.abbreviation})` })) };
    },
    blockedReason: (options, isGm) => (options.era_id?.length ? null : isGm
      ? 'This world has no eras yet. Add one on the Timeline page to date an event.'
      : 'No era of the calendar is shared with you yet, so an event cannot be dated. Ask the GM to share one.'),
  },
  // "My old mentor" from a sheet; "my rival was <other legend>" from a legend (there the link is a relationship,
  // its label how it is linked, listed on both NPCs). Race, occupation and the rest are filled in on the NPC's page.
  npc: {
    title: 'Related NPCs',
    singular: 'NPC',
    article: 'an',
    icon: User,
    quickFields: [{ key: 'name', label: 'Name', placeholder: 'e.g. Old Mira' }],
    nameField: 'name',
    hint: (c) => c.occupation || undefined,
    linkPlaceholder: 'e.g. Childhood mentor, rival',
    pagePath: (basePath, id) => `${basePath}/npcs/${id}`,
    loadCandidates: (scope) => npcService.getNpcs(scope),
  },
};

// A quick field's typed value: a select's id and a number as numbers (commas allowed in a year), text trimmed.
const fieldValue = (field, raw) => {
  const text = String(raw ?? '').trim();
  if (field.type === 'select' || field.type === 'number') {
    const n = Number(text.replace(/,/g, ''));
    return text === '' || Number.isNaN(n) ? null : n;
  }
  return text;
};

const EMPTY_FORM = { fields: {}, description: '', existingId: '' };

/**
 * World content linked to a STARTING POINT — a character sheet, an NPC or an organization (backend
 * gm/worlds/anchors.py): the list, Create new (a quick create, then edit on its page), Link existing and Unlink. The
 * ONE block all of those pages use; there is
 * never a second create form per type.
 *
 * The X: for the GM it removes the link (the piece stays); for a player it shows only on their own link to a piece only
 * they have worked on, and deletes that piece after a confirm (`unlink_deletes`). The server decides both.
 *
 * Props: anchorType 'character' | 'npc' | 'organization'; anchorId; contentType (a LINKED_TYPES key); canManage — the reader may
 * create / link / unlink here (the server enforces it; this only hides the controls); linkPlaceholder — optional, an
 * example of "how it is linked" that fits this page better than the type's own; onLinksChange(links) — optional, told
 * the list once it has loaded and after every change (pass a stable function).
 */
export default function LinkedContentBlock({
  anchorType, anchorId, contentType, canManage, linkPlaceholder, onLinksChange,
}) {
  const config = LINKED_TYPES[contentType];
  const { scope, basePath, isGm } = useContentScope();
  // The select fields' choices; null until loaded (a type without loadOptions has none to load).
  const [options, setOptions] = useState(config.loadOptions ? null : {});
  const [links, setLinks] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState(null); // null | 'create' | 'link'
  const [form, setForm] = useState(EMPTY_FORM);
  const [candidates, setCandidates] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    anchorService.list(anchorType, anchorId, contentType)
      .then(list => { if (!cancelled) { setLinks(list); setLoaded(true); } })
      .catch(() => { if (!cancelled) setLinks([]); });
    return () => { cancelled = true; };
  }, [anchorType, anchorId, contentType]);

  useEffect(() => { if (loaded) onLinksChange?.(links); }, [loaded, links, onLinksChange]);

  useEffect(() => {
    if (!config.loadOptions || !canManage || !scope) return undefined;
    let cancelled = false;
    config.loadOptions(scope, isGm).then(o => { if (!cancelled) setOptions(o); })
      .catch(() => { if (!cancelled) setOptions({}); });
    return () => { cancelled = true; };
  }, [config, canManage, scope, isGm]);

  const blocked = options && config.blockedReason ? config.blockedReason(options, isGm) : null;

  const open = useCallback((next) => {
    setMode(m => (m === next ? null : next));
    setForm(EMPTY_FORM);
    setError('');
    if (candidates === null && scope) {
      config.loadCandidates(scope).then(setCandidates).catch(() => setCandidates([]));
    }
  }, [candidates, scope, config]);

  // Never offered: what is already linked, or the starting point itself (an NPC is not its own relationship).
  const linkedIds = useMemo(() => new Set(links.map(l => l.content_id)), [links]);
  const unlinked = useMemo(
    () => (candidates ?? []).filter(c => !linkedIds.has(c.id) && !(anchorType === contentType && c.id === anchorId)),
    [candidates, linkedIds, anchorType, contentType, anchorId],
  );

  // "Do you mean …?" — what the reader can already see with a name like the one being typed, so a piece is linked
  // rather than made twice. One that is ALREADY linked here is named too (not silently left out — QA read the empty
  // box as "the check does nothing" twice, and it let a duplicate be made).
  const typedName = (form.fields[config.nameField] ?? '').trim().toLowerCase();
  const nameMatches = (name) => typedName.length >= 2 && (name ?? '').toLowerCase().includes(typedName);
  const matches = unlinked.filter(c => nameMatches(c[config.nameField])).slice(0, 5);
  const alreadyLinked = links.filter(l => nameMatches(l.name)).slice(0, 5);

  // The server orders the list (events in timeline order, the rest by name — anchors.list_links), so after an add the
  // new link shows at once at the end, then the list is reloaded in the server's order.
  const added = (link) => {
    setLinks(ls => [...ls, link]);
    setMode(null);
    setForm(EMPTY_FORM);
    anchorService.list(anchorType, anchorId, contentType)
      .then(list => { if (list.some(l => l.id === link.id)) setLinks(list); })
      .catch(() => {});
  };

  const run = async (call) => {
    setSaving(true);
    setError('');
    try {
      added(await call());
    } catch (err) {
      setError(err.response?.data?.detail || `Failed to save the ${config.singular}`);
    } finally {
      setSaving(false);
    }
  };

  const handleCreate = () => run(() => anchorService.create(
    anchorType, anchorId, contentType,
    Object.fromEntries(config.quickFields.map(f => [f.key, fieldValue(f, form.fields[f.key])])),
    form.description.trim(),
  ));

  const handleLink = (contentId) => run(() => anchorService.linkExisting(
    anchorType, anchorId, contentType, Number(contentId), form.description.trim(),
  ));

  // The GM's X only removes the link. A player's X shows only on their own link to a piece only they have worked on,
  // and removing it DELETES the piece (Robert, 2026-12-11) — so it asks first.
  const handleUnlink = async (link) => {
    if (link.unlink_deletes && !window.confirm(
      `Delete "${link.name}"? Only you have worked on it, so removing it deletes the ${config.singular} entirely.`,
    )) return;
    const linkId = link.id;
    try {
      await anchorService.unlink(anchorType, anchorId, contentType, linkId);
      setLinks(ls => ls.filter(l => l.id !== linkId));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to remove the link');
    }
  };

  const quickFilled = config.quickFields.every(f => {
    const v = fieldValue(f, form.fields[f.key]);
    return v !== null && v !== '';
  });
  const setField = (key, value) => setForm(s => ({ ...s, fields: { ...s.fields, [key]: value } }));
  const Icon = config.icon;

  return (
    <div className="rounded-lg border bg-card" data-testid={`linked-${contentType}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b">
        <div>
          <h2 className="font-semibold text-sm">{config.title}</h2>
          {links.length > 0 && <span className="text-xs text-muted-foreground">{links.length} linked</span>}
        </div>
        {canManage && (
          <div className="flex gap-2">
            <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => open('link')}
              data-testid={`link-existing-${contentType}`}>
              <Link2 className="h-3 w-3" /> {mode === 'link' ? 'Cancel' : 'Link existing'}
            </Button>
            {!blocked && (
              <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => open('create')}
                disabled={options === null} data-testid={`create-${contentType}`}>
                <Plus className="h-3 w-3" /> {mode === 'create' ? 'Cancel' : 'Create new'}
              </Button>
            )}
          </div>
        )}
      </div>

      {canManage && blocked && (
        <p className="px-4 pt-3 text-xs text-muted-foreground" data-testid={`create-blocked-${contentType}`}>{blocked}</p>
      )}

      {canManage && mode && (
        <div className="p-4 border-b bg-muted/20 space-y-3">
          {mode === 'create' && (
            <>
              {config.quickFields.map(f => (
                <div key={f.key} className="space-y-1">
                  <Label className="text-xs" htmlFor={`quick-${contentType}-${f.key}`}>{f.label} *</Label>
                  {f.type === 'select' ? (
                    <Select value={form.fields[f.key] ?? ''} onValueChange={v => setField(f.key, v)}>
                      <SelectTrigger id={`quick-${contentType}-${f.key}`} className="h-8 text-sm"
                        data-testid={`quick-${contentType}-${f.key}`}>
                        <SelectValue placeholder={`Choose an ${f.label.toLowerCase()}…`} />
                      </SelectTrigger>
                      <SelectContent>
                        {(options?.[f.key] ?? []).map(o => <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Input id={`quick-${contentType}-${f.key}`} value={form.fields[f.key] ?? ''} placeholder={f.placeholder}
                      className="h-8 text-sm" inputMode={f.type === 'number' ? 'numeric' : undefined}
                      onChange={e => setField(f.key, e.target.value)} />
                  )}
                </div>
              ))}
              {(matches.length > 0 || alreadyLinked.length > 0) && (
                <div className="rounded-md border border-dashed p-2 space-y-1" data-testid="did-you-mean">
                  <p className="text-xs text-muted-foreground">Do you mean …?</p>
                  {alreadyLinked.map(l => (
                    <div key={`linked-${l.id}`} className="flex items-center justify-between gap-2 text-sm"
                      data-testid={`already-linked-${l.content_id}`}>
                      <span>{l.name}</span>
                      <span className="text-xs text-muted-foreground">Already linked</span>
                    </div>
                  ))}
                  {matches.map(c => (
                    <div key={c.id} className="flex items-center justify-between gap-2 text-sm">
                      <span>{c[config.nameField]}</span>
                      <Button size="sm" variant="ghost" className="h-6 text-xs" disabled={saving}
                        onClick={() => handleLink(c.id)}>Link this one</Button>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
          {mode === 'link' && (
            unlinked.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                {candidates === null ? 'Loading…' : `No other ${config.singular} you can see to link.`}
              </p>
            ) : (
              <div className="space-y-1">
                <Label className="text-xs">{config.singular[0].toUpperCase() + config.singular.slice(1)}</Label>
                <SearchSelect value={form.existingId} onValueChange={v => setForm(s => ({ ...s, existingId: v }))}
                  className="h-8 text-sm" data-testid={`existing-${contentType}-select`}
                  aria-label={config.singular[0].toUpperCase() + config.singular.slice(1)}
                  placeholder={`Choose ${config.article ?? 'a'} ${config.singular}…`}
                  options={unlinked.map(c => ({ value: String(c.id), label: c[config.nameField], hint: config.hint?.(c) }))} />
              </div>
            )
          )}
          <div className="space-y-1">
            <Label className="text-xs" htmlFor={`link-desc-${contentType}`}>How it is linked (optional)</Label>
            <Input id={`link-desc-${contentType}`} value={form.description} placeholder={linkPlaceholder ?? config.linkPlaceholder}
              className="h-8 text-sm" onChange={e => setForm(s => ({ ...s, description: e.target.value }))} />
          </div>
          {mode === 'create' && (
            <p className="text-xs text-muted-foreground">Fill in the rest on its own page once it is made.</p>
          )}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setMode(null)}>Cancel</Button>
            {mode === 'create' ? (
              <Button size="sm" className="h-7 text-xs" onClick={handleCreate} disabled={saving || !quickFilled}>
                {saving ? 'Saving…' : `Create ${config.singular}`}
              </Button>
            ) : (
              <Button size="sm" className="h-7 text-xs" onClick={() => handleLink(form.existingId)}
                disabled={saving || !form.existingId}>
                {saving ? 'Saving…' : 'Link'}
              </Button>
            )}
          </div>
        </div>
      )}

      {error && <p className="px-4 pt-3 text-xs text-destructive" role="alert">{error}</p>}

      <div className="p-4 space-y-2">
        {links.length === 0 ? (
          <p className="text-sm text-muted-foreground text-center py-4">No {config.title.toLowerCase()} linked.</p>
        ) : (
          links.map(link => (
            <div key={link.id} className="flex items-start gap-3 rounded-md border bg-muted/20 p-3"
              data-testid={`linked-${contentType}-${link.content_id}`}>
              <Icon className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
              <div className="flex-1 min-w-0">
                <Link to={config.pagePath(basePath, link.content_id)} className="font-medium text-sm hover:underline">
                  {link.name}
                </Link>
                {link.summary && <p className="text-xs text-muted-foreground mt-0.5">{link.summary}</p>}
                {link.description && <p className="text-xs text-muted-foreground italic mt-0.5">{link.description}</p>}
              </div>
              {link.can_edit && (
                <span className="text-xs text-muted-foreground flex items-center gap-1 shrink-0" title="You can edit it on its page">
                  <Pencil className="h-3 w-3" /> Editable
                </span>
              )}
              {link.can_unlink && (
                <button onClick={() => handleUnlink(link)}
                  aria-label={link.unlink_deletes ? `Delete ${link.name}` : `Unlink ${link.name}`}
                  title={link.unlink_deletes ? `Delete this ${config.singular}` : 'Remove the link'}
                  className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-destructive flex-shrink-0"
                  data-testid={`unlink-${contentType}-${link.id}`}>
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
