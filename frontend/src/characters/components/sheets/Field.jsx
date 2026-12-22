import { Label } from '@/components/ui/label';
import { cn } from '@/lib/utils';

/**
 * The grid of Fields every class sheet lays out (Max HP / Current / Temp, Speed / AC / …).
 * Phone-first: one column on a phone, two from `sm`, three from `md`. It replaced a fixed
 * `grid grid-cols-3 gap-3` in 23 files, which squeezed three number inputs into a 375px screen.
 */
export const FIELD_GRID_CLASSES = 'grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3';

export function FieldGrid({ className, children, ...props }) {
  return (
    <div className={cn(FIELD_GRID_CLASSES, className)} {...props}>
      {children}
    </div>
  );
}

/**
 * Labelled field wrapper shared by every class sheet (hand-written + data-driven ClassSheet).
 *
 * MUST stay at module scope. Each sheet used to declare its own identical copy INSIDE its
 * component body, which makes it a brand-new component type on every render — React then
 * unmounts and remounts the whole subtree, destroying local state in anything it wraps
 * (a half-typed custom instrument, an open subclass dialog). See the nested-component
 * guard in src/test/noNestedComponents.test.js.
 */
export default function Field({ label, children }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}
