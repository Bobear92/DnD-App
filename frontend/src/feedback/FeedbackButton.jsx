import { useEffect, useState } from 'react';
import { MessageSquareWarning } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/auth/AuthContext';
import FeedbackDialog from './FeedbackDialog';

const SENT_NOTICE_MS = 4000;

/**
 * The Feedback button — mounted ONCE, in App.jsx, so it is on every page (pages wrap themselves individually and most
 * do not use MainLayout). Shown only to a logged-in user; the server rejects anyone else anyway.
 */
export default function FeedbackButton() {
  const { user } = useAuth() ?? {};
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(null); // null, or { failedShots }

  useEffect(() => {
    if (!sent) return undefined;
    const timer = setTimeout(() => setSent(null), SENT_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [sent]);

  if (!user) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="fixed bottom-4 right-4 z-40 shadow-lg"
        onClick={() => setOpen(true)}
      >
        <MessageSquareWarning className="h-4 w-4" />
        Feedback
      </Button>
      <FeedbackDialog open={open} onOpenChange={setOpen} onSent={(result) => setSent(result ?? {})} />
      {sent && (
        <div role="status" className="fixed bottom-16 right-4 z-50 rounded-md border border-border bg-card px-4 py-2 text-sm text-foreground shadow-lg">
          Thanks — your report was sent.
          {sent.failedShots > 0 && ` ${sent.failedShots === 1 ? 'One screenshot' : `${sent.failedShots} screenshots`} could not be attached.`}
        </div>
      )}
    </>
  );
}
