import React, { useEffect, useState } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import revealService from '@/shared/revealService';

// Bookkeeping columns a version carries but a reader does not need to see.
const HIDDEN_KEYS = new Set([
  'id', 'world_id', 'created_at', 'updated_at', 'created_by_user_id', 'revealed_sections', 'image_path', 'position',
]);

const prettify = (key) => key.replace(/_id$/, '').replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase());

function formatValue(value) {
  if (Array.isArray(value)) return value.join(', ');
  if (value && typeof value === 'object') return JSON.stringify(value, null, 2);
  return String(value);
}

function formatWhen(iso) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString();
}

/**
 * Every saved version of a piece of editable world content (an NPC, a location, a timeline event), newest first: who
 * saved it and when, and what it said. The GM can restore an older version (it becomes the newest one); a player
 * reads each version redacted like the piece itself — the server does that (gm/worlds/revisions.py).
 *
 * Props: worldId + contentType + contentId identify the piece; isGm shows Restore; fieldLabels maps a field to the
 * label the page uses for it; formatField(field, value) may return the text for a value (a location id → its name);
 * onRestored() lets the page reload the piece.
 */
export default function RevisionHistory({
  worldId, contentType, contentId, isGm, fieldLabels = {}, formatField, onRestored,
}) {
  const [revisions, setRevisions] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [restoringId, setRestoringId] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    revealService.getRevisions(worldId, contentType, contentId)
      .then(list => { if (!cancelled) setRevisions(list); })
      .catch(err => { if (!cancelled) setError(err.response?.data?.detail || 'Failed to load history'); });
    return () => { cancelled = true; };
  }, [worldId, contentType, contentId]);

  const restore = async (rev) => {
    setRestoringId(rev.id);
    setError('');
    try {
      const list = await revealService.restoreRevision(worldId, contentType, contentId, rev.id);
      setRevisions(list);
      setOpenId(null);
      onRestored?.();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to restore');
    } finally {
      setRestoringId(null);
    }
  };

  if (error && !revisions) return <p className="text-sm text-destructive">{error}</p>;
  if (!revisions) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading history…
      </div>
    );
  }

  return (
    <Card data-testid="revision-history">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <History className="h-4 w-4" /> History
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {revisions.length === 0 && <p className="text-sm text-muted-foreground">No saved versions yet.</p>}
        {revisions.map((rev, i) => {
          const open = openId === rev.id;
          const fields = Object.entries(rev.snapshot || {})
            .filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0));
          return (
            <div key={rev.id} className="rounded-md border border-border p-3" data-testid={`revision-${rev.id}`}>
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm">
                  <span className="font-medium">
                    {rev.editor_name ?? (rev.editor_user_id == null ? 'Before history was kept' : 'Deleted user')}
                  </span>
                  <span className="text-muted-foreground"> · {formatWhen(rev.created_at)}</span>
                  {i === 0 && <span className="ml-2 text-xs text-muted-foreground">(current)</span>}
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" variant="ghost" onClick={() => setOpenId(open ? null : rev.id)}>
                    {open ? 'Hide' : 'View'}
                  </Button>
                  {isGm && i > 0 && (
                    <Button size="sm" variant="outline" onClick={() => restore(rev)} disabled={restoringId !== null}>
                      {restoringId === rev.id
                        ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        : <><RotateCcw className="h-3.5 w-3.5 mr-1" />Restore</>}
                    </Button>
                  )}
                </div>
              </div>
              {open && (
                <dl className="mt-3 space-y-2">
                  {fields.map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-xs font-medium text-muted-foreground">{fieldLabels[k] || prettify(k)}</dt>
                      <dd className="text-sm whitespace-pre-wrap">{formatField?.(k, v) ?? formatValue(v)}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
          );
        })}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
