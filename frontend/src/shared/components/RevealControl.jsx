import React, { useEffect, useState } from 'react';
import { Loader2, Share2, Users, User, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import revealService from '@/shared/revealService';

const ADD_PLACEHOLDER = '__add__';
const granteeKey = (type, id) => `${type}:${id}`;

/**
 * The "Shared with" picker (GM only): one row per campaign or player the piece is shared with. Each row toggles the
 * piece itself and each named section. Players see a section only while they can see the piece (through any grant).
 * The ONE reveal UI — every revealable type uses it (docs/systems/worlds-and-visibility.md).
 *
 * Props: worldId + contentType + contentId identify the piece; label names it ("NPC"); onSharedChange(bool) tells
 * the page whether the piece is shared with anyone now (for its shared/not-shared marker).
 */
export default function RevealControl({ worldId, contentType, contentId, label = 'this', onSharedChange }) {
  const [data, setData] = useState(null);
  const [grantees, setGrantees] = useState({ campaigns: [], players: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(null); // grantee key being saved

  useEffect(() => {
    let cancelled = false;
    setError('');
    Promise.all([
      revealService.getGrants(worldId, contentType, contentId),
      revealService.getGrantees(worldId),
    ]).then(([g, who]) => {
      if (cancelled) return;
      setData(g);
      setGrantees(who);
    }).catch(err => {
      if (!cancelled) setError(err.response?.data?.detail || 'Failed to load sharing');
    });
    return () => { cancelled = true; };
  }, [worldId, contentType, contentId]);

  const save = async (grant, piece, sections) => {
    const key = granteeKey(grant.grantee_type, grant.grantee_id);
    setBusy(key);
    setError('');
    try {
      const updated = await revealService.setGrant(worldId, contentType, contentId, {
        grantee_type: grant.grantee_type, grantee_id: grant.grantee_id, piece, sections,
      });
      setData(updated);
      onSharedChange?.(updated.grants.some(g => g.piece));
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update sharing');
    } finally {
      setBusy(null);
    }
  };

  if (error && !data) {
    return <p className="text-sm text-destructive">{error}</p>;
  }
  if (!data) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading sharing…
      </div>
    );
  }

  const allSections = data.sections.map(s => s.key);
  const taken = new Set(data.grants.map(g => granteeKey(g.grantee_type, g.grantee_id)));
  const addable = [
    ...grantees.campaigns
      .filter(c => !taken.has(granteeKey('campaign', c.id)))
      .map(c => ({ value: granteeKey('campaign', c.id), text: `Campaign: ${c.name}${c.status === 'ended' ? ' (ended)' : ''}` })),
    ...grantees.players
      .filter(p => !taken.has(granteeKey('user', p.id)))
      .map(p => ({ value: granteeKey('user', p.id), text: `Player: ${p.username}` })),
  ];

  const handleAdd = (value) => {
    if (value === ADD_PLACEHOLDER) return;
    const [type, id] = value.split(':');
    // Adding shares the whole piece; untick what they should not know yet.
    save({ grantee_type: type, grantee_id: Number(id) }, true, allSections);
  };

  return (
    <Card data-testid="reveal-control">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <Share2 className="h-4 w-4" /> Shared with
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.grants.length === 0 && (
          <p className="text-sm text-muted-foreground">Not shared — only you can see {label}.</p>
        )}

        {data.grants.map(grant => {
          const key = granteeKey(grant.grantee_type, grant.grantee_id);
          const Icon = grant.grantee_type === 'campaign' ? Users : User;
          const toggleSection = (section) => {
            const next = grant.sections.includes(section)
              ? grant.sections.filter(s => s !== section)
              : [...grant.sections, section];
            save(grant, grant.piece, next);
          };
          return (
            <div key={key} className="rounded-md border border-border p-3 space-y-2" data-testid={`grant-${key}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  {grant.name}
                  {grant.campaign_status === 'ended' && <Badge variant="outline" className="text-xs">Ended</Badge>}
                  {busy === key && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                </div>
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  title={`Stop sharing with ${grant.name}`}
                  aria-label={`Stop sharing with ${grant.name}`}
                  onClick={() => save(grant, false, [])}
                  disabled={busy === key}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <ToggleChip
                  pressed={grant.piece}
                  disabled={busy === key}
                  onClick={() => save(grant, !grant.piece, grant.sections)}
                  strong
                >
                  Name &amp; existence
                </ToggleChip>
                {data.sections.map(s => (
                  <ToggleChip
                    key={s.key}
                    pressed={grant.sections.includes(s.key)}
                    disabled={busy === key}
                    onClick={() => toggleSection(s.key)}
                  >
                    {s.label}
                  </ToggleChip>
                ))}
              </div>
              {!grant.piece && grant.sections.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Sections only: shown once {label} is visible to them through another share.
                </p>
              )}
            </div>
          );
        })}

        {addable.length > 0 && (
          <Select value={ADD_PLACEHOLDER} onValueChange={handleAdd}>
            <SelectTrigger className="w-full sm:w-72" data-testid="reveal-add">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ADD_PLACEHOLDER} disabled>Share with…</SelectItem>
              {addable.map(a => <SelectItem key={a.value} value={a.value}>{a.text}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

function ToggleChip({ pressed, disabled, onClick, strong, children }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-full border px-2.5 py-0.5 text-xs transition-colors disabled:opacity-50',
        pressed
          ? 'border-primary bg-primary/15 text-foreground'
          : 'border-border text-muted-foreground hover:text-foreground',
        strong && 'font-medium',
      )}
    >
      {children}
    </button>
  );
}
