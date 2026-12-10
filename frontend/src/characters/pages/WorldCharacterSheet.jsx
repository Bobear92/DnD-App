import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import MainLayout from '@/shared/components/layout/MainLayout';
import { useAuth } from '@/auth/AuthContext';
import { CampaignOverride } from '@/campaigns/CampaignContext';
import characterService from '../characterService';
import CharacterDetail from './CharacterDetail';

/**
 * A character's sheet seen from the world (/worlds/:worldId/campaigns/:campaignId/characters/:characterId, T7).
 *
 * The sheet needs its OWN campaign's settings (edition, alignment, currency, leveling) — a player may be reading a
 * character shared from a campaign they are not in, so it cannot come from the entered campaign. The world character
 * list returns those settings; CampaignOverride hands them to the sheet without entering the campaign. The backend
 * lets that player read the campaign's homebrew only while the character is visible to them.
 */
export default function WorldCharacterSheet() {
  const { worldId, campaignId } = useParams();
  const { user } = useAuth() || {};
  const [campaign, setCampaign] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    characterService.getWorldCharacters(worldId).then((result) => {
      if (!live) return;
      const found = result.success && result.data.campaigns.find(c => String(c.id) === String(campaignId));
      if (found) setCampaign(found);
      else setError(result.success ? "You can't see this character." : result.error);
    });
    return () => { live = false; };
  }, [worldId, campaignId]);

  if (error) {
    return <MainLayout><p role="alert" className="p-6 text-sm text-destructive">{error}</p></MainLayout>;
  }
  if (!campaign) {
    return <MainLayout><p className="p-6 text-sm text-muted-foreground">Loading character...</p></MainLayout>;
  }
  const userRole = campaign.created_by === user?.id ? 'gm' : 'player';
  return (
    <CampaignOverride campaign={{ ...campaign, userRole }}>
      <CharacterDetail />
    </CampaignOverride>
  );
}
