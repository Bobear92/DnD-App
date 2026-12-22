import { useState, useEffect } from 'react';
import { useParams } from 'react-router-dom';
import { ReferencePageHeader, EditionToggle } from '@/encyclopedia/components/MechanicsPage';
import { useCampaign } from '../../campaigns/CampaignContext';
import classService from '../../characters/classService';
import ClassOverview from '@/characters/components/classData/ClassOverview';

/**
 * The encyclopedia's page for ONE class — the linkable target the Classes tab never had (there,
 * a class is selected into local state, which nothing outside the tab can address). Sibling of
 * SubclassPage, one segment shorter.
 *
 * The body is the same `ClassOverview` the Classes tab and the creation flow render, so the
 * reference text has one source. Unlike the character sheet — which lists only the features you
 * have EARNED — this shows the class at every level, which is the reason to come here from a sheet.
 *
 * Route: /campaigns/:campaignId/encyclopedia/classes/:className
 */
export default function ClassPage() {
  const { campaignId, className } = useParams();
  const { campaign } = useCampaign();
  const campaignEdition = campaign?.edition === '5.5e' ? '5.5e' : '5e';

  const cls = decodeURIComponent(className ?? '');

  const [edition, setEdition] = useState(campaignEdition);
  const [classData, setClassData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setClassData(null);
    classService.getClassByName(cls, edition, campaignId).then((data) => {
      if (cancelled) return;
      setClassData(data);
      setLoading(false);
    });
    return () => { cancelled = true; };
  }, [cls, edition, campaignId]);

  return (
    <div className="flex flex-col h-full min-h-0">
      {/* Edition toggle — a class can differ between editions (or, like Artificer, exist in one
          only, in which case ClassOverview shows its own "unavailable" state). */}
      <ReferencePageHeader
        backTestId="class-page-back"
        title={cls}
        subtitle="Class reference — every level"
        width="max-w-4xl"
        actions={<EditionToggle edition={edition} onChange={setEdition} testIdPrefix="class-page" />}
      />

      {/* Body — the same max-w-4xl column as the header */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        <div className="max-w-4xl mx-auto px-4 py-5 sm:p-6" data-testid="class-page-body">
          <ClassOverview
            classData={classData}
            loading={loading}
            maneuversTo={`/campaigns/${campaignId}/encyclopedia/maneuvers`}
          />
        </div>
      </div>
    </div>
  );
}
