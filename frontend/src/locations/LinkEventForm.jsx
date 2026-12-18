import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import settingsService from '@/settings/settingsService';

/** GM only: link an existing event to a location from its Timeline tab — the same link the Timeline page makes. */
export default function LinkEventForm({ scope, locationId, linkedIds, onLinked }) {
  const [events, setEvents] = useState([]);
  const [eventId, setEventId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    settingsService.getEvents(scope)
      .then(loaded => { if (!cancelled) setEvents(loaded); })
      .catch(() => { if (!cancelled) setError('Failed to load the events'); });
    return () => { cancelled = true; };
  }, [scope]);

  const link = async () => {
    setBusy(true);
    setError('');
    try {
      await settingsService.addEventLocation(scope, Number(eventId), {
        location_id: Number(locationId), description: note.trim() || undefined,
      });
      setEventId('');
      setNote('');
      await onLinked();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to link the event');
    } finally {
      setBusy(false);
    }
  };

  const free = events.filter(e => !linkedIds.includes(e.id));
  return (
    <div className="mt-4 space-y-2">
      {free.length > 0 && (
        <div className="flex flex-wrap gap-2">
          <Select value={eventId} onValueChange={setEventId}>
            <SelectTrigger className="h-8 text-xs flex-1 min-w-40" aria-label="Event">
              <SelectValue placeholder="Link an event…" />
            </SelectTrigger>
            <SelectContent>
              {free.map(e => <SelectItem key={e.id} value={String(e.id)}>{e.title}</SelectItem>)}
            </SelectContent>
          </Select>
          <Input className="h-8 text-xs w-40" placeholder="Note" aria-label="Event note" value={note}
            onChange={e => setNote(e.target.value)} />
          <Button size="sm" className="h-8" onClick={link} disabled={busy || !eventId}>
            <Plus className="w-3 h-3 mr-1" /> Link event
          </Button>
        </div>
      )}
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
    </div>
  );
}
