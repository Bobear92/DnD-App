import { Link, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * The one page shell every Encyclopedia mechanics page (Mechanics tab → Jumping, Armor Class, …) renders in.
 *
 * - Header (back link, icon + title, subtitle, optional `actions` such as the EditionToggle) and content share one
 *   centred `max-w-3xl` column, so on a big monitor lines stop at a readable width and the title sits above the text.
 * - Phone-first padding: `px-4` on a phone, `px-6` from `sm`. The header's actions drop below the title on a phone
 *   and sit to its right from `sm`.
 * - The content scrolls inside the shell (`flex-1 overflow-y-auto`), the header stays put.
 *
 * Also exported: `Section` (a titled prose block), `EditionToggle` (the 5e / 2024 switch) and `ReferencePageHeader`
 * (the header alone, for the class / subclass / maneuvers pages, whose bodies are not a prose column).
 *
 * Responsive rules: docs/systems/responsive.md. A new mechanics page uses this shell rather than its own layout.
 */
export function MechanicsPage({ children, ...header }) {
  return (
    <div className="flex flex-col h-full min-h-0" data-testid="mechanics-page">
      <ReferencePageHeader {...header} />

      {/* Content */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 py-5 sm:p-6 space-y-6" data-testid="mechanics-page-body">
          {children}
        </div>
      </div>
    </div>
  );
}

/**
 * The header of an Encyclopedia reference page: back link, icon + title, subtitle, optional actions. Used by
 * MechanicsPage and by the class, subclass and maneuvers pages (whose bodies are not a prose column). `width` is
 * the max-width class of the column the header lines up with (the page's body column).
 */
export function ReferencePageHeader({
  backTestId, icon: Icon, iconClassName, title, subtitle, actions, width = 'max-w-3xl',
}) {
  const { campaignId } = useParams();
  return (
    <div className="py-4 border-b border-border shrink-0">
      {/* The padding sits INSIDE the column, as in the body, so the title lines up with the text below it */}
      <div
        className={cn(width, 'mx-auto px-4 sm:px-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4')}
        data-testid="mechanics-page-header"
      >
        <div className="min-w-0">
          <Link
            to={`/campaigns/${campaignId}/encyclopedia`}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground mb-1"
            data-testid={backTestId}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Encyclopedia
          </Link>
          <h1 className="flex items-center gap-2 text-xl font-bold break-words">
            {Icon && <Icon className={cn('w-5 h-5 shrink-0', iconClassName)} />}
            {title}
          </h1>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>
        {actions && <div className="shrink-0">{actions}</div>}
      </div>
    </div>
  );
}

/** A titled block of prose on a mechanics page. */
export function Section({ title, children }) {
  return (
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      <div className="text-sm text-muted-foreground leading-relaxed space-y-2">{children}</div>
    </section>
  );
}

/**
 * The 5e / 2024 switch for a mechanics page whose rules differ by edition. `testIdPrefix` keeps each page's
 * existing test ids (`<prefix>-edition-5e`, `<prefix>-edition-5.5e`).
 */
export function EditionToggle({ edition, onChange, testIdPrefix = 'encyclopedia' }) {
  return (
    <div className="inline-flex items-center gap-1 bg-muted rounded-lg p-1">
      {['5e', '5.5e'].map((ed) => (
        <button
          key={ed}
          type="button"
          onClick={() => onChange(ed)}
          data-testid={`${testIdPrefix}-edition-${ed}`}
          aria-pressed={edition === ed}
          className={cn(
            'px-3 py-1.5 rounded-md text-sm font-medium transition-colors',
            edition === ed ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
          )}
        >
          {ed === '5.5e' ? '2024' : '5e'}
        </button>
      ))}
    </div>
  );
}
