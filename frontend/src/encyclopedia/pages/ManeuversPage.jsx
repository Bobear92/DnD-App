import { useMemo, useState } from 'react';
import { Swords, ChevronRight, Search } from 'lucide-react';
import { ReferencePageHeader, EditionToggle } from '@/encyclopedia/components/MechanicsPage';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { useCampaign } from '../../campaigns/CampaignContext';
import { getManeuvers } from '@/characters/components/classData/maneuversData';

export default function ManeuversPage() {
  const { campaign } = useCampaign();
  const campaignEdition = campaign?.edition === '5.5e' ? '5.5e' : '5e';

  const [edition, setEdition] = useState(campaignEdition);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState({});

  const toggle = (name) => setExpanded((prev) => ({ ...prev, [name]: !prev[name] }));

  const maneuvers = useMemo(() => getManeuvers(edition), [edition]);
  const filtered = maneuvers.filter((m) =>
    !search || m.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex flex-col h-full min-h-0">
      <ReferencePageHeader
        backTestId="maneuvers-back"
        icon={Swords}
        iconClassName="text-red-600 dark:text-red-400"
        title="Battle Master Maneuvers"
        subtitle="Available to the Battle Master fighter and to anyone who takes the Martial Adept feat."
        actions={<EditionToggle edition={edition} onChange={setEdition} testIdPrefix="maneuvers" />}
      />

      {/* Filter bar — lined up with the list column */}
      <div className="shrink-0 py-3 sm:py-4 border-b border-border">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search maneuvers…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8 h-9"
              data-testid="maneuvers-search"
            />
          </div>
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 py-4 space-y-2">
          <div className="text-xs text-muted-foreground px-1">
            {filtered.length} maneuver{filtered.length !== 1 ? 's' : ''}
          </div>
          {filtered.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-muted-foreground text-sm gap-2">
              <Swords className="h-8 w-8 opacity-30" />
              <span>No maneuvers match your search.</span>
            </div>
          ) : (
            filtered.map((m) => {
              const isOpen = !!expanded[m.name];
              return (
                <div key={m.name} className="rounded-lg border border-border bg-card">
                  <button
                    type="button"
                    onClick={() => toggle(m.name)}
                    aria-expanded={isOpen}
                    data-testid={`maneuver-toggle-${m.name}`}
                    className="w-full flex items-center gap-2 px-4 py-3 text-left group"
                  >
                    <ChevronRight
                      className={cn(
                        'w-4 h-4 shrink-0 text-muted-foreground transition-transform duration-150',
                        isOpen && 'rotate-90'
                      )}
                    />
                    <span className="text-sm font-semibold text-red-700 dark:text-red-400 group-hover:underline">
                      {m.name}
                    </span>
                  </button>
                  {isOpen && (
                    <p className="text-sm text-muted-foreground leading-relaxed px-4 pb-3 pl-10">
                      {m.description}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
