import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

/**
 * "What will be lost" lines from counts: only the non-zero ones, each pluralised.
 * `entries` = [[count, 'character', 'characters'], ...].
 */
export function describeCounts(entries) {
  return entries
    .filter(([count]) => count > 0)
    .map(([count, one, many]) => `${count} ${count === 1 ? one : many}`);
}

/**
 * THE confirm step for a permanent delete (a campaign, a world): it lists what will be lost, then the user must type
 * the exact name before the delete button enables. Typing the name — not a fixed word like "DELETE" — makes them read
 * WHICH thing they are destroying. The server checks the same name, trimmed.
 *
 * - `consequences`: lines of what goes with it (see describeCounts).
 * - `blockedReason`: when set, the delete cannot happen yet (a world that still has campaigns) — no input is shown.
 * - `onConfirm(typedName)` returns the service result; a failure's `error` is shown in the dialog.
 */
export default function TypeNameToConfirmDialog({
  open, onOpenChange, title, kind, name, consequences = [], blockedReason = null, loading = false, onConfirm,
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (open) {
      setTyped('');
      setError('');
    }
  }, [open]);

  const target = (name || '').trim();
  const matches = target !== '' && typed.trim() === target;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!matches || busy) return;
    setBusy(true);
    const result = await onConfirm(typed);
    setBusy(false);
    if (result && !result.success) setError(result.error);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <AlertTriangle className="h-5 w-5" /> {title}
          </DialogTitle>
          <DialogDescription>
            This permanently deletes the {kind} <span className="font-semibold text-foreground">{name}</span>. It
            cannot be undone.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="text-sm text-muted-foreground">Checking what would be deleted…</p>
        ) : blockedReason ? (
          <>
            <p role="alert" data-testid="delete-blocked" className="text-sm text-foreground">{blockedReason}</p>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {consequences.length > 0 && (
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Deleted along with it:</p>
                <ul data-testid="delete-consequences" className="list-disc space-y-0.5 pl-5 text-sm text-foreground">
                  {consequences.map((line) => <li key={line}>{line}</li>)}
                </ul>
              </div>
            )}
            <div className="space-y-2">
              <Label htmlFor="confirm-delete-name">
                Type <span className="font-semibold text-foreground">{name}</span> to confirm
              </Label>
              <Input
                id="confirm-delete-name"
                data-testid="confirm-delete-name"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                autoFocus
              />
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
              <Button type="submit" variant="destructive" data-testid="confirm-delete" disabled={!matches || busy}>
                {busy ? 'Deleting…' : `Delete ${kind}`}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
