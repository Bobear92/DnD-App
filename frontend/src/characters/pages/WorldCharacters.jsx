import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import MainLayout from '@/shared/components/layout/MainLayout';
import { useAuth } from '@/auth/AuthContext';
import { useContentScope } from '@/shared/contentScope';
import characterService from '../characterService';
import { CharacterCard } from './CharacterList';

/**
 * A world's characters, across every campaign in it (World vs campaign T7, /worlds/:worldId/characters).
 *
 * Robert, 2026-12-09: a player sees the WORLD, not a campaign — campaigns only decide what they are allowed to see.
 * So this lists every character the caller may read (the GM: all; a player: their own plus those shared with them or
 * with any campaign they are in), grouped by the campaign it lives in. Sharing and deleting stay on the campaign's own
 * Characters page; this page reads.
 */
function grid(characters, user, onView) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {characters.map(ch => (
        <CharacterCard
          key={ch.id}
          character={ch}
          isGm={false}
          isOwner={ch.user_id === user?.id}
          displayAsPlayer
          showCheckbox={false}
          onView={() => onView(ch)}
        />
      ))}
    </div>
  );
}

/** One campaign's characters for the GM, a sub-tab per player (Robert, T7 QA: a big world gets messy). */
function CampaignPlayersTabs({ characters, user, onView }) {
  const players = [];
  for (const ch of characters) {
    if (!players.some(p => p.userId === ch.user_id)) {
      players.push({ userId: ch.user_id, name: ch.owner_username || `Player ${ch.user_id}` });
    }
  }
  players.sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Tabs defaultValue="all" className="space-y-4">
      <TabsList className="flex-wrap h-auto" aria-label="Players">
        <TabsTrigger value="all">All ({characters.length})</TabsTrigger>
        {players.map(p => (
          <TabsTrigger key={p.userId} value={`player-${p.userId}`}>
            {p.name} ({characters.filter(c => c.user_id === p.userId).length})
          </TabsTrigger>
        ))}
      </TabsList>
      <TabsContent value="all">{grid(characters, user, onView)}</TabsContent>
      {players.map(p => (
        <TabsContent key={p.userId} value={`player-${p.userId}`}>
          {grid(characters.filter(c => c.user_id === p.userId), user, onView)}
        </TabsContent>
      ))}
    </Tabs>
  );
}

export default function WorldCharacters() {
  const navigate = useNavigate();
  const { worldId } = useParams();
  const { user } = useAuth() || {};
  const { isGm } = useContentScope();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    characterService.getWorldCharacters(worldId).then((result) => {
      if (!live) return;
      if (result.success) setData(result.data);
      else setError(result.error);
    });
    return () => { live = false; };
  }, [worldId]);

  const openSheet = (ch) => navigate(`/worlds/${worldId}/campaigns/${ch.campaign_id}/characters/${ch.id}`);
  const groups = (data?.campaigns || []).map(c => ({
    campaign: c,
    characters: data.characters.filter(ch => ch.campaign_id === c.id),
  }));

  return (
    <MainLayout>
      <div className="p-6 space-y-6">
        <div>
          <h1 className="text-2xl font-bold">Characters</h1>
          <p className="text-sm text-muted-foreground">
            {isGm
              ? 'Every character in this world, by campaign.'
              : 'Your characters and the ones shared with you, from every campaign in this world.'}
          </p>
        </div>

        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!data && !error && <p className="text-sm text-muted-foreground">Loading characters...</p>}
        {data && groups.length === 0 && (
          <p className="text-sm text-muted-foreground">No characters to show yet.</p>
        )}

        {/* The GM: a tab per campaign, then per player. A player's list is short — sections. */}
        {isGm && groups.length > 0 && (
          <Tabs defaultValue={`campaign-${groups[0].campaign.id}`} className="space-y-4">
            <TabsList className="flex-wrap h-auto" aria-label="Campaigns">
              {groups.map(({ campaign, characters }) => (
                <TabsTrigger key={campaign.id} value={`campaign-${campaign.id}`}>
                  {campaign.name} ({characters.length}){campaign.status === 'ended' ? ' · Ended' : ''}
                </TabsTrigger>
              ))}
            </TabsList>
            {groups.map(({ campaign, characters }) => (
              <TabsContent key={campaign.id} value={`campaign-${campaign.id}`}>
                <CampaignPlayersTabs characters={characters} user={user} onView={openSheet} />
              </TabsContent>
            ))}
          </Tabs>
        )}

        {!isGm && groups.map(({ campaign, characters }) => (
          <section key={campaign.id} aria-label={campaign.name} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-semibold">
              {campaign.name}
              {campaign.status === 'ended' && <Badge variant="outline">Ended</Badge>}
            </h2>
            {grid(characters, user, openSheet)}
          </section>
        ))}
      </div>
    </MainLayout>
  );
}
