import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDown, ArrowUp, EyeOff, Landmark, Pencil, Plus, Swords, User, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useCampaign } from '@/campaigns/CampaignContext';
import { campaignFeatures } from '@/campaigns/campaignFeatures';
import characterService from '@/characters/characterService';
import npcService from '@/npcs/npcService';
import { useContentScope } from '@/shared/contentScope';
import anchorService from '@/shared/anchorService';
import organizationService, { mapEmblemUrl } from './organizationService';

const EMPTY_FORM = { target: '', role: '', gm_note: '', is_secret: false };
const ICONS = { npc: User, character: Swords, organization: Landmark };

const errorText = (err, fallback) => {
  const detail = err.response?.data?.detail;
  return typeof detail === 'string' ? detail : fallback;
};

const characterPath = (basePath, isWorld, campaignId, worldId, person) => (
  !isWorld && String(person.campaign_id) === String(campaignId)
    ? `${basePath}/characters/${person.id}`
    // A character of another campaign opens on the world's own sheet.
    : `/worlds/${worldId}/campaigns/${person.campaign_id}/characters/${person.id}`
);

/**
 * What differs between the two ends of a membership — DATA, so the organization's Members tab and a person's
 * Organizations block are one component.
 *   other(row): the end this list names, as { type, id, name, image_path }.
 *   loadChoices: who may be added, as [{ value: 'npc:3', label }]; value is the `type:id` of the other end.
 */
const SIDES = {
  organization: {
    title: 'Members', singular: 'member', pickLabel: 'Person', ordered: true, rolePlaceholder: 'e.g. Leader, Spy',
    hint: 'Players see a member only when Members is shared with them and they can see that person.',
    other: (row) => row.person,
    loadChoices: async ({ scope, worldId, showCharacters }) => {
      const [npcs, characters] = await Promise.all([
        npcService.getNpcs(scope),
        showCharacters ? characterService.getWorldCharacters(worldId) : null,
      ]);
      if (characters && !characters.success) throw new Error(characters.error);
      const campaignNames = Object.fromEntries((characters?.data.campaigns ?? []).map(c => [c.id, c.name]));
      return [
        // The older version a move leaves behind is never added: its newer one is.
        ...(characters?.data.characters ?? []).filter(c => !c.superseded_by_id).map(c => (
          { value: `character:${c.id}`, label: `${c.name} (character, ${campaignNames[c.campaign_id] ?? 'campaign'})` })),
        ...npcs.map(n => ({ value: `npc:${n.id}`, label: n.name })),
      ];
    },
  },
  person: {
    title: 'Organizations', singular: 'organization', pickLabel: 'Organization', ordered: false,
    rolePlaceholder: 'e.g. Leader, Spy',
    hint: "Players see this only when the organization's Members are shared with them.",
    other: (row) => ({ ...row.organization, type: 'organization' }),
    loadChoices: async ({ scope }) => (await organizationService.getOrganizations(scope))
      .map(o => ({ value: `organization:${o.id}`, label: o.name })),
  },
};

function RoleAndNoteFields({ idPrefix, form, setField, rolePlaceholder }) {
  return (
    <>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`${idPrefix}-role`}>Role</Label>
        <Input id={`${idPrefix}-role`} className="h-8 text-sm" maxLength={200} value={form.role}
          placeholder={rolePlaceholder} onChange={e => setField('role', e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor={`${idPrefix}-note`}>GM note (only you see it)</Label>
        <Textarea id={`${idPrefix}-note`} rows={2} className="text-sm" value={form.gm_note}
          onChange={e => setField('gm_note', e.target.value)} />
      </div>
    </>
  );
}

/**
 * Memberships seen from one end: an organization's members, or the organizations of an NPC or a character
 * (docs/systems/organizations.md). The server already left out what this reader may not see.
 *
 * Props: side 'organization' (+ organizationId, worldId) | 'person' (+ person { type, id }); rows and onChange(rows);
 * canManage — the GM, outside Player View; preview — Player View: secret members are hidden, as from a player.
 */
export default function MembershipBlock({
  side, rows, onChange, organizationId, worldId, person, canManage, preview = false,
}) {
  const config = SIDES[side];
  const { scope, isWorld, isGm, basePath } = useContentScope();
  const { campaign } = useCampaign() || {};
  // A world-building campaign has no character sheets, so it lists no character members (they are kept).
  const showCharacters = campaignFeatures(isWorld ? null : campaign).characters;

  const [adding, setAdding] = useState(false);
  const [choices, setChoices] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(EMPTY_FORM);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const shown = rows.filter(r => (showCharacters || r.person.type !== 'character') && !(preview && r.is_secret));
  const taken = new Set(rows.map(config.other).map(o => `${o.type}:${o.id}`));
  const free = (choices ?? []).filter(c => !taken.has(c.value));

  const run = async (call) => {
    setBusy(true);
    setError('');
    try {
      await call();
    } catch (err) {
      setError(errorText(err, 'Failed to save the change'));
    } finally {
      setBusy(false);
    }
  };

  const toggleAdd = async () => {
    setForm(EMPTY_FORM);
    setError('');
    setAdding(a => !a);
    if (choices !== null) return;
    try {
      setChoices(await config.loadChoices({ scope, worldId, showCharacters }));
    } catch (err) {
      setError(errorText(err, 'Failed to load who can be added'));
    }
  };

  const handleAdd = () => run(async () => {
    const [type, id] = form.target.split(':');
    const target = side === 'organization' ? { type, id: Number(id) } : person;
    const added = await organizationService.addMember(scope, side === 'organization' ? organizationId : Number(id), {
      person_type: target.type, person_id: target.id, role: form.role, gm_note: form.gm_note, is_secret: form.is_secret,
    });
    const next = [...rows, added];
    onChange(config.ordered ? next : next.sort((a, b) => a.organization.name.localeCompare(b.organization.name)));
    setAdding(false);
    setForm(EMPTY_FORM);
  });

  const update = (row, changes) => run(async () => {
    const updated = await organizationService.updateMember(scope, row.organization.id, row.id, changes);
    onChange(rows.map(r => (r.id === row.id ? updated : r)));
    setEditingId(null);
  });

  const remove = (row) => {
    if (!window.confirm(`Remove ${row.person.name} from ${row.organization.name}? The role and note are lost.`)) return;
    run(async () => {
      await organizationService.removeMember(scope, row.organization.id, row.id);
      onChange(rows.filter(r => r.id !== row.id));
    });
  };

  // Swaps two SHOWN neighbours inside the full order, which the server wants whole.
  const move = (index, step) => run(async () => {
    const ids = rows.map(r => r.id);
    const [a, b] = [ids.indexOf(shown[index].id), ids.indexOf(shown[index + step].id)];
    [ids[a], ids[b]] = [ids[b], ids[a]];
    onChange(await organizationService.reorderMembers(scope, organizationId, ids));
  });

  const pathOf = (other) => ({
    organization: () => `${basePath}/organizations/${other.id}`,
    npc: () => `${basePath}/npcs/${other.id}`,
    character: () => characterPath(basePath, isWorld, scope, worldId, other),
  })[other.type]();

  return (
    <div className="rounded-lg border bg-card" data-testid={`memberships-${side}`}>
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b">
        <div>
          <h2 className="font-semibold text-sm">{config.title}</h2>
          {canManage && <p className="text-xs text-muted-foreground">{config.hint}</p>}
        </div>
        {canManage && (
          <Button size="sm" variant="outline" className="h-7 text-xs gap-1 shrink-0" onClick={toggleAdd}>
            {adding ? 'Cancel' : <><Plus className="h-3 w-3" /> Add {config.singular}</>}
          </Button>
        )}
      </div>

      {canManage && adding && (
        <div className="p-4 border-b bg-muted/20 space-y-3" data-testid="membership-add-form">
          {free.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {choices !== null ? `No other ${side === 'organization' ? 'person' : 'organization'} to add.` : !error && 'Loading…'}
            </p>
          ) : (
            <>
              <div className="space-y-1">
                <Label className="text-xs">{config.pickLabel}</Label>
                <Select value={form.target} onValueChange={v => setForm(f => ({ ...f, target: v }))}>
                  <SelectTrigger className="h-8 text-sm" aria-label={config.pickLabel}>
                    <SelectValue placeholder="Choose…" />
                  </SelectTrigger>
                  <SelectContent>
                    {free.map(c => <SelectItem key={c.value} value={c.value}>{c.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <RoleAndNoteFields idPrefix={`add-${side}`} form={form} rolePlaceholder={config.rolePlaceholder}
                setField={(k, v) => setForm(f => ({ ...f, [k]: v }))} />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={form.is_secret}
                  onChange={e => setForm(f => ({ ...f, is_secret: e.target.checked }))} />
                Secret: hide this membership from players
              </label>
              <div className="flex justify-end">
                <Button size="sm" className="h-7 text-xs" onClick={handleAdd} disabled={busy || !form.target}>
                  {busy ? 'Saving…' : 'Add'}
                </Button>
              </div>
            </>
          )}
        </div>
      )}

      {error && <p className="px-4 pt-3 text-xs text-destructive" role="alert">{error}</p>}

      <div className="p-4 space-y-2">
        {shown.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">No {config.title.toLowerCase()} yet.</p>
        )}
        {shown.map((row, index) => {
          const other = config.other(row);
          const Icon = ICONS[other.type];
          return (
            <div key={row.id} className="rounded-md border bg-muted/20 p-3 space-y-3" data-testid={`membership-${row.id}`}>
              <div className="flex flex-wrap items-center gap-3">
                {other.image_path
                  ? <img src={mapEmblemUrl(other.image_path)} alt="" className="h-10 w-10 rounded object-cover shrink-0" />
                  : <span className="h-10 w-10 rounded bg-muted flex items-center justify-center shrink-0">
                      <Icon className="h-5 w-5 text-muted-foreground" />
                    </span>}
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link to={pathOf(other)} className="font-medium text-sm hover:underline break-words">{other.name}</Link>
                    {row.is_secret && (
                      <Badge variant="outline" className="text-amber-400 gap-1"><EyeOff className="h-3 w-3" /> Secret</Badge>
                    )}
                  </div>
                  {row.role && <p className="text-xs text-muted-foreground mt-0.5 break-words">{row.role}</p>}
                  {/* The only player who gets such a row is the owner of the character. */}
                  {row.is_secret && !isGm && (
                    <p className="text-xs text-muted-foreground mt-0.5">Only you and the GM can see this.</p>
                  )}
                  {!preview && row.gm_note && (
                    <p className="text-xs text-muted-foreground italic mt-0.5 whitespace-pre-wrap break-words">GM note: {row.gm_note}</p>
                  )}
                </div>
                {canManage && (
                  <div className="flex items-center gap-1">
                    <Button size="sm" variant="outline" className="h-7 text-xs" disabled={busy}
                      aria-label={row.is_secret ? `Reveal ${other.name}` : `Make ${other.name} secret`}
                      onClick={() => update(row, { is_secret: !row.is_secret })}>
                      {row.is_secret ? 'Reveal' : 'Make secret'}
                    </Button>
                    {config.ordered && (
                      <>
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${other.name} up`}
                          disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUp className="h-4 w-4" /></Button>
                        <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Move ${other.name} down`}
                          disabled={busy || index === shown.length - 1} onClick={() => move(index, 1)}><ArrowDown className="h-4 w-4" /></Button>
                      </>
                    )}
                    <Button size="icon" variant="ghost" className="h-7 w-7" aria-label={`Edit ${other.name}`} disabled={busy}
                      onClick={() => {
                        setEditForm({ role: row.role ?? '', gm_note: row.gm_note ?? '' });
                        setEditingId(id => (id === row.id ? null : row.id));
                      }}><Pencil className="h-4 w-4" /></Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 hover:text-destructive" disabled={busy}
                      aria-label={`Remove ${other.name}`} onClick={() => remove(row)}><X className="h-4 w-4" /></Button>
                  </div>
                )}
              </div>
              {canManage && editingId === row.id && (
                <div className="space-y-3 border-t pt-3">
                  <RoleAndNoteFields idPrefix={`edit-${row.id}`} form={editForm} rolePlaceholder={config.rolePlaceholder}
                    setField={(k, v) => setEditForm(f => ({ ...f, [k]: v }))} />
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setEditingId(null)}>Cancel</Button>
                    <Button size="sm" className="h-7 text-xs" disabled={busy} onClick={() => update(row, editForm)}>Save member</Button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** "The gang I founded": a new organization made from a character sheet, the character its first member. */
function CreateOrganization({ characterId, onCreated }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      await anchorService.create('character', characterId, 'organization', { name: name.trim() }, role.trim());
      setOpen(false);
      setName('');
      setRole('');
      onCreated();
    } catch (err) {
      setError(errorText(err, 'Failed to create the organization'));
    } finally {
      setBusy(false);
    }
  };

  if (!open) {
    return (
      <Button size="sm" variant="outline" className="h-7 text-xs gap-1" onClick={() => setOpen(true)}>
        <Plus className="h-3 w-3" /> Create organization
      </Button>
    );
  }
  return (
    <div className="rounded-lg border bg-card p-4 space-y-3" data-testid="create-organization-form">
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="create-org-name">Name *</Label>
        <Input id="create-org-name" className="h-8 text-sm" maxLength={200} value={name}
          placeholder="e.g. The Lantern Crew" onChange={e => setName(e.target.value)} />
      </div>
      <div className="space-y-1">
        <Label className="text-xs" htmlFor="create-org-role">This character&apos;s role (optional)</Label>
        <Input id="create-org-role" className="h-8 text-sm" maxLength={200} value={role}
          placeholder="e.g. Founder" onChange={e => setRole(e.target.value)} />
      </div>
      <p className="text-xs text-muted-foreground">
        Everyone who can see this character will see it. Fill in the rest on its own page once it is made.
      </p>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setOpen(false)}>Cancel</Button>
        <Button size="sm" className="h-7 text-xs" onClick={create} disabled={busy || !name.trim()}>
          {busy ? 'Saving…' : 'Create'}
        </Button>
      </div>
    </div>
  );
}

/**
 * The organizations of an NPC or a character, on its own page. Loads itself; with none, only whoever can add one sees
 * anything. canCreate — a character's owner (or the GM) may make a new one from the sheet.
 */
export function PersonOrganizations({ personType, personId, canManage, canCreate = false, preview = false }) {
  const { scope } = useContentScope();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => { setRows(null); }, [scope, personType, personId]);

  useEffect(() => {
    let cancelled = false;
    setError('');
    organizationService.getMemberships(scope, personType, personId)
      .then(loaded => { if (!cancelled) setRows(loaded); })
      .catch(err => { if (!cancelled) setError(errorText(err, 'Failed to load the organizations')); });
    return () => { cancelled = true; };
  }, [scope, personType, personId, reload]);

  if (error) return <p role="alert" className="text-sm text-destructive">{error}</p>;
  if (!rows) return null;
  const listed = canManage || rows.some(r => !(preview && r.is_secret));
  if (!listed && !canCreate) return null;
  return (
    <div className="space-y-3">
      {listed && (
        <MembershipBlock side="person" person={{ type: personType, id: personId }} rows={rows} onChange={setRows}
          canManage={canManage} preview={preview} />
      )}
      {canCreate && <CreateOrganization characterId={personId} onCreated={() => setReload(n => n + 1)} />}
    </div>
  );
}
