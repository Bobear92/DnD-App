import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Bug, ImagePlus, Lightbulb, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { useCampaign } from '@/campaigns/CampaignContext';
import feedbackService, {
  MAX_MESSAGE, MAX_SCREENSHOTS, MAX_SCREENSHOT_BYTES, SCREENSHOT_TYPES,
} from './feedbackService';
import { captureContext } from './captureContext';

/** What the sender is told goes with their message, and who reads it — keep in step with what captureContext and the
 *  server attach, and with what the feedback helper passes to the AI (feedback-mcp/). */
export const DISCLOSURE =
  "Along with your message we send the page you're on, a copy of what's on screen, any recent errors, and any screenshots you add. "
  + 'An AI assistant helps sort feedback. It reads your message, including any names in it, and details such as the page, your browser and any errors.';

const KINDS = [
  { value: 'bug', label: 'Bug', Icon: Bug, placeholder: 'What happened, and what did you expect to happen?' },
  { value: 'suggestion', label: 'Suggestion', Icon: Lightbulb, placeholder: 'What would make the app better for you?' },
];

const previewUrl = (file) => (typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : '');
const releaseUrl = (url) => { if (url && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url); };

/** Why `file` cannot be attached, or null. The server checks the same (file_storage FEEDBACK_IMAGE). */
function screenshotProblem(file) {
  if (!SCREENSHOT_TYPES.includes(file.type)) return 'Screenshots must be PNG, JPEG or WebP images.';
  if (file.size > MAX_SCREENSHOT_BYTES) return 'Each screenshot must be 5 MB or smaller.';
  return null;
}

/** The image files in a paste (a screenshot copied to the clipboard arrives as a file item). */
export function imagesFromClipboard(clipboardData) {
  const items = Array.from(clipboardData?.items || []);
  return items.filter((i) => i.kind === 'file' && i.type.startsWith('image/')).map((i) => i.getAsFile()).filter(Boolean);
}

function errorText(error) {
  if (error?.response?.status === 429) return "You've sent a lot of reports this hour — please try again later.";
  return 'Your report could not be sent. Please try again.';
}

/** Bug report / suggestion form. The context is captured at Send, from the page the sender is on right then. */
export default function FeedbackDialog({ open, onOpenChange, onSent }) {
  const location = useLocation();
  const campaign = useCampaign()?.campaign ?? null;
  const [kind, setKind] = useState('bug');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [shots, setShots] = useState([]); // [{ file, url }]
  const [shotError, setShotError] = useState(null);
  const fileInput = useRef(null);
  const shotsRef = useRef(shots);
  shotsRef.current = shots;
  useEffect(() => () => shotsRef.current.forEach((s) => releaseUrl(s.url)), []);

  /** Add what fits (≤ MAX_SCREENSHOTS); say why anything was left out. */
  function addFiles(files) {
    const list = Array.from(files || []);
    if (!list.length) return;
    let problem = null;
    const room = MAX_SCREENSHOTS - shotsRef.current.length;
    const fitting = [];
    for (const file of list) {
      const why = screenshotProblem(file);
      if (why) problem = why;
      else if (fitting.length < room) fitting.push({ file, url: previewUrl(file) });
      else problem = `At most ${MAX_SCREENSHOTS} screenshots.`;
    }
    if (fitting.length) setShots((current) => [...current, ...fitting]);
    setShotError(problem);
  }

  function removeShot(index) {
    setShots((current) => {
      releaseUrl(current[index]?.url);
      return current.filter((_, i) => i !== index);
    });
    setShotError(null);
  }

  function handlePaste(event) {
    const images = imagesFromClipboard(event.clipboardData);
    if (!images.length) return; // a text paste goes into the message as usual
    event.preventDefault();
    addFiles(images);
  }

  const current = KINDS.find((k) => k.value === kind);
  const canSend = message.trim().length > 0 && message.length <= MAX_MESSAGE && !sending;

  async function send() {
    if (!canSend) return;
    setSending(true);
    setError(null);
    try {
      const { context, ...ids } = captureContext({ location, campaign });
      const receipt = await feedbackService.submit({ kind, message: message.trim(), ...ids, context });
      // The report is in; a screenshot that fails to upload must not lose it, so count failures and say so.
      let failedShots = 0;
      for (const { file } of shots) {
        try {
          await feedbackService.addScreenshot(receipt.id, file);
        } catch {
          failedShots += 1;
        }
      }
      shots.forEach((s) => releaseUrl(s.url));
      setShots([]);
      setShotError(null);
      setMessage('');
      setKind('bug');
      onSent?.({ failedShots });
      onOpenChange(false);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg" onPaste={handlePaste}>
        <DialogHeader>
          <DialogTitle>Send feedback</DialogTitle>
          <DialogDescription>Report a bug or suggest an improvement — it goes straight to the developer.</DialogDescription>
        </DialogHeader>

        <div className="flex gap-2" role="group" aria-label="Kind of feedback">
          {KINDS.map(({ value, label, Icon }) => (
            <Button
              key={value}
              type="button"
              variant={kind === value ? 'default' : 'outline'}
              size="sm"
              aria-pressed={kind === value}
              onClick={() => setKind(value)}
            >
              <Icon className="h-4 w-4" />
              {label}
            </Button>
          ))}
        </div>

        <div className="space-y-1">
          <Label htmlFor="feedback-message">Message</Label>
          <Textarea
            id="feedback-message"
            rows={6}
            maxLength={MAX_MESSAGE}
            value={message}
            placeholder={current.placeholder}
            onChange={(e) => setMessage(e.target.value)}
          />
          <p className={cn('text-right text-xs text-muted-foreground',
            message.length >= MAX_MESSAGE && 'text-destructive')}>
            {message.length.toLocaleString()} / {MAX_MESSAGE.toLocaleString()}
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label>Screenshots <span className="font-normal text-muted-foreground">(optional — paste or pick, up to {MAX_SCREENSHOTS})</span></Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={shots.length >= MAX_SCREENSHOTS}
              onClick={() => fileInput.current?.click()}
            >
              <ImagePlus className="h-4 w-4" /> Add
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept={SCREENSHOT_TYPES.join(',')}
              multiple
              hidden
              data-testid="screenshot-input"
              onChange={(e) => { addFiles(e.target.files); e.target.value = ''; }}
            />
          </div>
          {shots.length > 0 && (
            <ul className="flex flex-wrap gap-2" aria-label="Screenshots">
              {shots.map((shot, i) => (
                <li key={shot.url || `${shot.file.name}-${i}`} className="relative">
                  <img src={shot.url || undefined} alt={`Screenshot ${i + 1}`}
                    className="h-16 w-24 rounded border border-border bg-muted object-cover" />
                  <button
                    type="button"
                    aria-label={`Remove screenshot ${i + 1}`}
                    className="absolute -right-2 -top-2 rounded-full border border-border bg-card p-0.5 text-foreground hover:text-destructive"
                    onClick={() => removeShot(i)}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {shotError && <p className="text-xs text-destructive">{shotError}</p>}
        </div>

        <p className="text-xs text-muted-foreground">{DISCLOSURE}</p>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button type="button" onClick={send} disabled={!canSend}>{sending ? 'Sending…' : 'Send'}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
