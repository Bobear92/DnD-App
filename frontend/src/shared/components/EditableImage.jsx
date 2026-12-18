import React, { useRef, useState } from 'react';
import { Image as ImageIcon, Loader2, Upload, X } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';

const MAX_MB = 10;

/**
 * One picture of a piece of content — an NPC's portrait, an organization's emblem. Clicking it shows it large, for
 * every reader; whoever may change it also gets upload (button, drag-drop, or a click on the empty box) and remove.
 *
 * Props: `src` (null = none yet); `name` of the piece and `noun` ("portrait", "emblem") for the labels; `canChange`;
 * `onUpload(file)` and `onRemove()` return promises — a rejection's server message shows under the picture;
 * `icon` for the empty box; `fit` 'cover' | 'contain'; `className` sizes the box.
 */
export default function EditableImage({
  src, name, noun = 'picture', canChange = false, onUpload, onRemove, icon: Icon = ImageIcon, fit = 'cover',
  className = 'w-36 h-44', testId,
}) {
  const [enlarged, setEnlarged] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef(null);

  const run = async (action, fallback) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.response?.data?.detail || fallback);
    } finally {
      setBusy(false);
    }
  };

  const upload = (file) => {
    if (!file) return;
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`Image must be under ${MAX_MB} MB.`);
      return;
    }
    run(() => onUpload(file), 'Upload failed.');
  };

  const pick = () => inputRef.current?.click();

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    if (canChange) upload(e.dataTransfer.files?.[0]);
  };

  return (
    <div className="shrink-0">
      <Dialog open={enlarged && !!src} onOpenChange={setEnlarged}>
        <DialogContent className="max-w-[min(92vw,1100px)] w-auto p-3 bg-zinc-950">
          <DialogTitle className="sr-only">{name} {noun}</DialogTitle>
          <img
            src={src}
            alt={`${name} ${noun}, enlarged`}
            className="max-h-[85vh] max-w-full w-auto h-auto object-contain mx-auto rounded"
          />
        </DialogContent>
      </Dialog>

      <div
        className={cn(
          'rounded-lg border-2 border-dashed overflow-hidden flex items-center justify-center bg-muted relative transition-colors',
          className,
          (src || canChange) && 'cursor-pointer hover:border-primary',
          dragging && 'border-primary bg-primary/5',
        )}
        // With a picture, a click enlarges it; an empty box opens the file picker for whoever may upload.
        onClick={() => (src ? setEnlarged(true) : canChange && pick())}
        title={src ? 'Click to enlarge' : undefined}
        data-testid={testId}
        onDragOver={(e) => { e.preventDefault(); if (canChange) setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
      >
        {src ? (
          <img src={src} alt={name} className={cn('w-full h-full', fit === 'contain' ? 'object-contain' : 'object-cover')} />
        ) : (
          <div className="flex flex-col items-center gap-1 text-muted-foreground p-2 text-center">
            <Icon className="w-10 h-10 opacity-40" />
            {canChange && <span className="text-xs">Click or drop</span>}
          </div>
        )}
        {busy && (
          <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-white" />
          </div>
        )}
      </div>

      {canChange && (
        <div className="mt-2 flex flex-col gap-1">
          <button
            type="button"
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
            onClick={pick}
          >
            <Upload className="w-3 h-3" />
            {src ? `Change ${noun}` : `Upload ${noun}`}
          </button>
          {src && (
            <button
              type="button"
              className="text-xs text-destructive hover:text-destructive/80 flex items-center gap-1"
              onClick={() => run(onRemove, 'Failed to remove image.')}
              disabled={busy}
            >
              <X className="w-3 h-3" /> Remove
            </button>
          )}
          {error && <p className="text-xs text-destructive">{error}</p>}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={`${name} ${noun} file`}
            onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }}
          />
        </div>
      )}
    </div>
  );
}
