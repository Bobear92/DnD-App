import React from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

/**
 * The GM's button that opens the "Shared with" picker (<RevealControl>) for one piece of content. A worded button,
 * not a bare share icon — Robert, 2026-12-09: the share icon was hard to find and reads as "send someone a link".
 *
 * Props: onClick; `shared` (true / false / undefined) colours it — green eye when shared with anyone, struck eye when
 * not, neutral when unknown; `name` names the piece for screen readers ("Visibility: The Founding"); `size` 'xs' for
 * dense cards (timeline events), 'sm' otherwise.
 */
export default function VisibilityButton({ onClick, shared, name, size = 'sm', className }) {
  const Icon = shared === false ? EyeOff : Eye;
  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      onClick={onClick}
      aria-label={name ? `Visibility: ${name}` : 'Visibility'}
      title="Who can see this"
      className={cn(size === 'xs' ? 'h-6 px-2 text-xs gap-1' : 'h-7 px-2 text-xs gap-1.5', className)}
    >
      <Icon className={cn(size === 'xs' ? 'w-3 h-3' : 'w-3.5 h-3.5',
        shared === true ? 'text-green-600' : 'text-muted-foreground')} />
      Visibility
    </Button>
  );
}
