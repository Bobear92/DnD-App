import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Bug, Inbox, Lightbulb, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { uploadUrl } from '@/lib/api';
import feedbackService, { MAX_MESSAGE } from '@/feedback/feedbackService';

/**
 * The admin's feedback inbox (`/admin/feedback`, AdminRoute): every bug report and suggestion, newest first. Triage is
 * New → Seen → Done; Done archives (hidden unless that filter is picked), Delete removes for good.
 * docs/tickets/feedback-button.md T3.
 */

/** `value` is the `?status=` sent; null = everything not archived (the server's default). */
export const VIEWS = [
  { value: null, label: 'Open' },
  { value: 'new', label: 'New' },
  { value: 'seen', label: 'Seen' },
  { value: 'done', label: 'Done' },
];

const STATUSES = [
  { value: 'new', label: 'New' },
  { value: 'seen', label: 'Seen' },
  { value: 'done', label: 'Done' },
];

const inView = (view, status) => (view === null ? status !== 'done' : status === view);

function formatWhen(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : date.toLocaleString();
}

/** A linked record's name; the link went (SET NULL) when the record was deleted, but the name was kept as text. */
function Where({ label, name, id }) {
  if (!name) return null;
  return (
    <span>
      <span className="text-muted-foreground">{label}:</span> {name}
      {id == null && <span className="text-muted-foreground"> (deleted)</span>}
    </span>
  );
}

const SNAPSHOT_LABELS = { character: 'Character', npc: 'NPC', location: 'Location', organization: 'Organization', session: 'Session' };

/** The screenshots the sender attached: thumbnails, each opening the full image in a new tab. */
function Screenshots({ keys }) {
  if (!keys?.length) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Screenshots">
      {keys.map((key, i) => (
        <li key={key}>
          <a href={uploadUrl(key)} target="_blank" rel="noreferrer" title="Open full size">
            <img src={uploadUrl(key)} alt={`Screenshot ${i + 1}`}
              className="h-24 w-36 rounded border border-border bg-muted object-cover hover:border-primary" />
          </a>
        </li>
      ))}
    </ul>
  );
}

/** The record the page showed, as the sender saw it (gm/personal notes stripped on the server). Loaded on first open:
 *  a character's data is large, so the list carries only its summary. */
function SnapshotPanel({ reportId, summary }) {
  const [state, setState] = useState({ loading: false, data: null, error: false });
  if (!summary) return null;

  const onToggle = async (event) => {
    if (!event.currentTarget.open || state.data || state.loading) return;
    setState({ loading: true, data: null, error: false });
    try {
      const full = await feedbackService.get(reportId);
      setState({ loading: false, data: full.snapshot?.data ?? {}, error: false });
    } catch {
      setState({ loading: false, data: null, error: true });
    }
  };

  return (
    <details className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm" onToggle={onToggle}>
      <summary className="cursor-pointer text-muted-foreground">
        What was on screen — {SNAPSHOT_LABELS[summary.type] ?? summary.type}{summary.name ? `: ${summary.name}` : ''}
      </summary>
      <div className="mt-2">
        {state.loading && <p className="text-muted-foreground">Loading…</p>}
        {state.error && <p className="text-destructive">Could not load the snapshot.</p>}
        {state.data && (
          <pre data-testid="snapshot-data" className="max-h-96 overflow-auto whitespace-pre-wrap break-all text-xs text-muted-foreground">
            {JSON.stringify(state.data, null, 2)}
          </pre>
        )}
      </div>
    </details>
  );
}

const timeOf = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleTimeString();
};

/** The failed calls and script errors in the sender's tab just before they sent it (lib/recentErrors.js). */
function RecentErrors({ recent }) {
  const requests = recent?.failed_requests ?? [];
  const errors = recent?.errors ?? [];
  const count = requests.length + errors.length;
  if (!count) return null;
  return (
    <details className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm">
      <summary className="cursor-pointer text-destructive">Recent errors ({count})</summary>
      <ul className="mt-2 space-y-1 font-mono text-xs text-foreground">
        {requests.map((r, i) => (
          <li key={`r${i}`}>
            <span className="text-muted-foreground">{timeOf(r.at)}</span> {r.method} {r.path} → {r.status ?? r.code}
          </li>
        ))}
        {errors.map((e, i) => (
          <li key={`e${i}`}>
            <span className="text-muted-foreground">{timeOf(e.at)} [{e.source}]</span> {e.message}
            {e.where && <div className="pl-4 text-muted-foreground">{e.where}</div>}
          </li>
        ))}
      </ul>
    </details>
  );
}

/** One report. Module scope: never declare in-render (the note being typed would be wiped by a parent re-render). */
function ReportCard({ report, busy, onStatus, onSaveNote, onDelete }) {
  const [note, setNote] = useState(report.admin_note ?? '');
  // Take a newly SAVED note into the box (adjust-state-on-prop-change, during render). Not a useEffect: that also ran
  // after mount, and when the cards mount from the async load React may run it late — after the admin had started
  // typing — wiping what they typed (CI caught it, 2026-12-23).
  const [savedNote, setSavedNote] = useState(report.admin_note);
  if (report.admin_note !== savedNote) {
    setSavedNote(report.admin_note);
    setNote(report.admin_note ?? '');
  }

  const isBug = report.kind === 'bug';
  const KindIcon = isBug ? Bug : Lightbulb;
  const route = report.context?.route;
  const noteChanged = note !== (report.admin_note ?? '');
  const { recent, ...contextShown } = report.context ?? {}; // recent errors have their own panel

  return (
    <Card data-testid={`report-${report.id}`} className={cn(report.status === 'new' && 'border-primary/60')}>
      <CardHeader className="space-y-2 pb-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Badge variant={isBug ? 'destructive' : 'secondary'} className="gap-1">
            <KindIcon className="h-3 w-3" /> {isBug ? 'Bug' : 'Suggestion'}
          </Badge>
          {report.status === 'new' && <Badge>New</Badge>}
          <span className="font-medium text-foreground">{report.user_name}</span>
          <span className="text-muted-foreground">{formatWhen(report.created_at)}</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-foreground">
          <Where label="World" name={report.world_name} id={report.world_id} />
          <Where label="Campaign" name={report.campaign_name} id={report.campaign_id} />
          <Where label="Character" name={report.character_name} id={report.character_id} />
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="whitespace-pre-wrap text-sm text-foreground">{report.message}</p>

        <Screenshots keys={report.screenshots} />
        <SnapshotPanel reportId={report.id} summary={report.snapshot_summary} />
        <RecentErrors recent={recent} />

        <details className="rounded-md border border-border bg-muted/30 px-3 py-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">
            Context{route ? ` — ${route}` : ''}
          </summary>
          <div className="mt-2 space-y-2">
            {route && (
              <Link to={route} className="text-primary underline-offset-2 hover:underline">Open this page</Link>
            )}
            <pre className="overflow-x-auto whitespace-pre-wrap break-all text-xs text-muted-foreground">
              {JSON.stringify(contextShown, null, 2)}
            </pre>
          </div>
        </details>

        <div className="space-y-2">
          <Label htmlFor={`note-${report.id}`}>Private note</Label>
          <Textarea
            id={`note-${report.id}`}
            value={note}
            maxLength={MAX_MESSAGE}
            rows={2}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1" role="group" aria-label="Status">
              {STATUSES.map((s) => (
                <Button
                  key={s.value}
                  type="button"
                  size="sm"
                  variant={report.status === s.value ? 'default' : 'outline'}
                  aria-pressed={report.status === s.value}
                  disabled={busy}
                  onClick={() => report.status !== s.value && onStatus(report, s.value)}
                >
                  {s.label}
                </Button>
              ))}
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={busy || !noteChanged}
              onClick={() => onSaveNote(report, note.trim() || null)}
            >
              Save note
            </Button>
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => onDelete(report)}
          >
            <Trash2 className="mr-1 h-4 w-4" /> Delete
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

export default function FeedbackAdminPage() {
  const navigate = useNavigate();
  const [view, setView] = useState(null);
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async (status) => {
    setLoading(true);
    setError('');
    try {
      setReports(await feedbackService.list(status));
    } catch {
      setError('Could not load the reports.');
    }
    setLoading(false);
  }, []);

  useEffect(() => { load(view); }, [load, view]);

  /** PATCH, then put the result in place — or drop it when it no longer belongs in this view (marked Done in Open). */
  const patch = async (report, changes) => {
    setBusyId(report.id);
    setError('');
    try {
      const updated = await feedbackService.update(report.id, changes);
      setReports((rows) => (inView(view, updated.status)
        ? rows.map((r) => (r.id === updated.id ? { ...r, ...updated } : r))
        : rows.filter((r) => r.id !== updated.id)));
    } catch {
      setError('Could not save that change.');
    }
    setBusyId(null);
  };

  const handleDelete = async (report) => {
    if (!window.confirm(`Delete this report from ${report.user_name}? This cannot be undone.`)) return;
    setBusyId(report.id);
    setError('');
    try {
      await feedbackService.remove(report.id);
      setReports((rows) => rows.filter((r) => r.id !== report.id));
    } catch {
      setError('Could not delete that report.');
    }
    setBusyId(null);
  };

  return (
    <div className="min-h-screen bg-background">
      <div className="mx-auto max-w-4xl space-y-6 px-4 py-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <h1 className="flex items-center gap-2 text-3xl font-bold text-foreground">
            <Inbox className="h-7 w-7 text-primary" /> Feedback
          </h1>
          <Button variant="outline" size="sm" onClick={() => navigate('/campaigns')}>
            <ArrowLeft className="mr-1 h-4 w-4" /> Your Worlds
          </Button>
        </header>

        <div className="flex gap-2" role="group" aria-label="Show">
          {VIEWS.map((v) => (
            <Button
              key={v.label}
              type="button"
              size="sm"
              variant={view === v.value ? 'default' : 'outline'}
              aria-pressed={view === v.value}
              onClick={() => setView(v.value)}
            >
              {v.label}
            </Button>
          ))}
        </div>

        {error && (
          <div role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-2 text-sm text-destructive">
            {error}
          </div>
        )}

        {loading ? (
          <p className="text-muted-foreground">Loading reports...</p>
        ) : reports.length === 0 ? (
          <p data-testid="no-reports" className="rounded-lg border border-dashed border-border p-10 text-center text-muted-foreground">
            No reports here.
          </p>
        ) : (
          <div className="space-y-4">
            {reports.map((r) => (
              <ReportCard
                key={r.id}
                report={r}
                busy={busyId === r.id}
                onStatus={(report, status) => patch(report, { status })}
                onSaveNote={(report, adminNote) => patch(report, { admin_note: adminNote })}
                onDelete={handleDelete}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
