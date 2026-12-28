import React from 'react';
import { Link } from 'react-router-dom';

/**
 * Stands where an "add a link" picker would be when there is nothing left to pick, so the picker never just vanishes
 * (Robert, 2026-12-27: it read as "I can't link a second NPC"). `what` is the plural ("NPCs"); `to` the page that
 * creates them; `anyLinked` picks "other"; `failed` = the list did not load, so say that instead of "none".
 */
export default function NothingToLink({ what, to, anyLinked = false, failed = false }) {
  return (
    <p className="mt-2 text-xs text-muted-foreground">
      {failed ? `Could not load the ${what} to link. Reload the page to try again.` : (
        <>
          There are no {anyLinked ? 'other ' : ''}{what} in this world to link.{' '}
          <Link to={to} className="text-primary underline underline-offset-2">Create one</Link>
        </>
      )}
    </p>
  );
}
