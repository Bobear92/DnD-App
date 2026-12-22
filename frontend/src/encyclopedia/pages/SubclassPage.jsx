import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { ReferencePageHeader, EditionToggle } from '@/encyclopedia/components/MechanicsPage';
import { useCampaign } from '../../campaigns/CampaignContext';
import SubclassOverview from '@/characters/components/subclass/SubclassOverview';

/**
 * The encyclopedia's page for ONE subclass — the linkable target the Classes tab never had
 * (there, a subclass opens in a dialog, which nothing outside the tab can address).
 *
 * The body is the same `SubclassOverview` the Classes tab and the creation flow render, so the
 * reference text has one source. Unlike the character sheet's `SubclassDetails` — which shows only
 * the features you have EARNED — this shows the whole subclass at every level, which is the reason
 * to come here from a sheet.
 *
 * Route: /campaigns/:campaignId/encyclopedia/classes/:className/:subclassName
 * Both names are URL-decoded (a subclass name has spaces: "Arcane Archer").
 */
export default function SubclassPage() {
  const { campaignId, className, subclassName } = useParams();
  const { campaign } = useCampaign();
  const campaignEdition = campaign?.edition === '5.5e' ? '5.5e' : '5e';

  const [edition, setEdition] = useState(campaignEdition);

  const cls = decodeURIComponent(className ?? '');
  const sub = decodeURIComponent(subclassName ?? '');

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Edition toggle — a subclass can exist in one edition only, in which case the other
          edition shows SubclassOverview's own "not available" state rather than a blank page. */}
      <ReferencePageHeader
        backTestId="subclass-page-back"
        title={sub}
        subtitle={`${cls} subclass`}
        width="max-w-4xl"
        actions={<EditionToggle edition={edition} onChange={setEdition} testIdPrefix="subclass-page" />}
      />

      {/* Body */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-5 sm:p-6" data-testid="subclass-page-body">
          <SubclassOverview
            className={cls}
            subclassName={sub}
            edition={edition}
            maneuversTo={`/campaigns/${campaignId}/encyclopedia/maneuvers`}
          />
        </div>
      </div>
    </div>
  );
}
