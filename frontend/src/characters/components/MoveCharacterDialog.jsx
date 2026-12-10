import React, { useEffect, useState } from 'react';
import { AlertTriangle, Ban, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import characterService from '@/characters/characterService';
import worldService from '@/campaigns/worldService';

/**
 * GM only: move a character to another campaign of its world (World vs campaign T6) — the backend COPIES it and
 * freezes the original. Picking a campaign asks the
 * backend for a dry run, which says whether the move is BLOCKED (a different edition, an ended campaign) and lists
 * WARNINGS (campaign homebrew the character uses, an owner who is not a player there, encounters it leaves). A
 * blocked move cannot be confirmed; with warnings the button reads "Move anyway". The backend decides all of it —
 * this dialog never predicts.
 *
 * Props: character ({id, name, campaign_id, world_id}); onClose(); onMoved(preview, campaign) after a move.
 */
export default function MoveCharacterDialog({ character, onClose, onMoved }) {
  const [campaigns, setCampaigns] = useState(null);
  const [targetId, setTargetId] = useState(null);
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    worldService.getWorld(character.world_id).then(result => {
      if (cancelled) return;
      if (result.success) {
        setCampaigns((result.data.campaigns || []).filter(c => c.id !== character.campaign_id));
      } else {
        setError(result.error);
        setCampaigns([]);
      }
    });
    return () => { cancelled = true; };
  }, [character.world_id, character.campaign_id]);

  const pick = async (value) => {
    const id = Number(value);
    setTargetId(id);
    setPreview(null);
    setError('');
    setChecking(true);
    const result = await characterService.moveCharacter(character.id, id, { dryRun: true });
    setChecking(false);
    if (result.success) setPreview(result.data);
    else setError(result.error);
  };

  const move = async () => {
    setMoving(true);
    const result = await characterService.moveCharacter(character.id, targetId);
    setMoving(false);
    if (result.success) onMoved?.(result.data, campaigns.find(c => c.id === targetId));
    else setError(result.error);
  };

  const warnings = preview?.warnings || [];
  const canMove = preview && !preview.blocked && !moving;

  return (
    <Dialog open onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Move {character.name}</DialogTitle>
          <DialogDescription>
            To another campaign of this world. The character is copied there as a new, unshared character (share it
            with its Visibility button); this one stays here, frozen, as the older version.
          </DialogDescription>
        </DialogHeader>

        {campaigns === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading campaigns…
          </div>
        ) : campaigns.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="move-no-campaigns">
            This world has no other campaign to move the character to.
          </p>
        ) : (
          <Select value={targetId ? String(targetId) : undefined} onValueChange={pick}>
            <SelectTrigger aria-label="Campaign to move to"><SelectValue placeholder="Choose a campaign" /></SelectTrigger>
            <SelectContent>
              {campaigns.map(c => (
                <SelectItem key={c.id} value={String(c.id)}>
                  {c.name} · {c.edition}{c.status === 'ended' ? ' · ended' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {checking && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Checking…
          </div>
        )}

        {preview?.blocked && (
          <div className="flex gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive"
            data-testid="move-blocked">
            <Ban className="h-4 w-4 mt-0.5 shrink-0" /> <span>{preview.blocked}</span>
          </div>
        )}

        {warnings.length > 0 && (
          <ul className="space-y-1 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm"
            data-testid="move-warnings">
            {warnings.map(w => (
              <li key={w} className="flex gap-2">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-500" /> <span>{w}</span>
              </li>
            ))}
          </ul>
        )}

        {error && <p className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={move} disabled={!canMove}>
            {moving && <Loader2 className="h-4 w-4 mr-1 animate-spin" />}
            {warnings.length > 0 && !preview?.blocked ? 'Move anyway' : 'Move'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
