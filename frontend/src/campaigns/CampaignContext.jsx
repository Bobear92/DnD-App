import { createContext, useContext, useMemo, useState } from 'react';

const CampaignContext = createContext(null);

export function CampaignProvider({ children }) {
  const [campaign, setCampaign] = useState(() => {
    try {
      const stored = localStorage.getItem('selectedCampaign');
      return stored ? JSON.parse(stored) : null;
    } catch {
      return null;
    }
  });

  function enterCampaign(campaignData) {
    setCampaign(campaignData);
    localStorage.setItem('selectedCampaign', JSON.stringify(campaignData));
  }

  function leaveCampaign() {
    setCampaign(null);
    localStorage.removeItem('selectedCampaign');
  }

  return (
    <CampaignContext.Provider value={{ campaign, enterCampaign, leaveCampaign }}>
      {children}
    </CampaignContext.Provider>
  );
}

/**
 * One subtree sees a fixed campaign, without entering it: the world's character sheet renders a character with ITS
 * campaign's settings (edition, rules), even for a player who is not in that campaign (World vs campaign T7). Nothing
 * is persisted; enterCampaign / leaveCampaign still reach the real provider (the GM's Move enters the target).
 */
export function CampaignOverride({ campaign, children }) {
  const parent = useContext(CampaignContext);
  const value = useMemo(() => ({
    campaign,
    enterCampaign: parent?.enterCampaign ?? (() => {}),
    leaveCampaign: parent?.leaveCampaign ?? (() => {}),
  }), [campaign, parent]);
  return <CampaignContext.Provider value={value}>{children}</CampaignContext.Provider>;
}

export function useCampaign() {
  return useContext(CampaignContext);
}
