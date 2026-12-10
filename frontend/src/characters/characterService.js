import { createApiClient } from '@/lib/apiClient';
import { API_BASE, uploadUrl } from '@/lib/api';

const API_URL = `${API_BASE}/characters`;

/**
 * The backend MERGES character_data into what is stored: a key missing from the request is left
 * alone (so a draft that lost a key can't erase it). Deleting a key must be explicit. The sheet
 * clears a key by setting it to `undefined`, which JSON.stringify would silently drop — so those
 * keys are turned into `character_data_remove` here, keeping every existing "clear it" write working.
 * Exported for tests.
 */
export function toUpdatePayload(update) {
  const cd = update?.character_data;
  if (!cd || typeof cd !== 'object') return update;
  const remove = Object.keys(cd).filter((k) => cd[k] === undefined);
  if (!remove.length) return update;
  const kept = Object.fromEntries(Object.entries(cd).filter(([, v]) => v !== undefined));
  return {
    ...update,
    character_data: kept,
    character_data_remove: [...new Set([...(update.character_data_remove ?? []), ...remove])],
  };
}

const api = createApiClient(API_URL, { headers: { 'Content-Type': 'application/json' } });

const characterService = {
  getCharactersByCampaign: async (campaignId) => {
    try {
      const response = await api.get(`/campaign/${campaignId}`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to fetch characters' };
    }
  },

  // Every character of a world the caller may read, across its campaigns (T7): { characters, campaigns }.
  getWorldCharacters: async (worldId) => {
    try {
      const response = await api.get(`/world/${worldId}`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to fetch characters' };
    }
  },

  getCharacterById: async (characterId) => {
    try {
      const response = await api.get(`/${characterId}`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to fetch character' };
    }
  },

  createCharacter: async (characterData) => {
    try {
      const response = await api.post('', characterData);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to create character' };
    }
  },

  updateCharacter: async (characterId, characterData) => {
    try {
      const response = await api.put(`/${characterId}`, toUpdatePayload(characterData));
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to update character' };
    }
  },

  deleteCharacter: async (characterId) => {
    try {
      await api.delete(`/${characterId}`);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to delete character' };
    }
  },

  // Who else may see a character is grants (revealService, content type 'character') — the old toggle is gone.

  // GM only: move a character to another campaign of the same world. `dryRun` returns the preview
  // ({ blocked, warnings }) without moving.
  moveCharacter: async (characterId, campaignId, { dryRun = false } = {}) => {
    try {
      const response = await api.post(`/${characterId}/move`, { campaign_id: campaignId, dry_run: dryRun });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to move character' };
    }
  },

  // ── Image ──────────────────────────────────────────────────────────────────

  uploadImage: async (characterId, file) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post(`/${characterId}/image`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to upload image' };
    }
  },

  deleteImage: async (characterId) => {
    try {
      const response = await api.delete(`/${characterId}/image`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to delete image' };
    }
  },

  // ── Theme music ──────────────────────────────────────────────────────────────

  uploadMusic: async (characterId, file) => {
    try {
      const formData = new FormData();
      formData.append('file', file);
      const response = await api.post(`/${characterId}/music`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to upload music' };
    }
  },

  deleteMusic: async (characterId) => {
    try {
      const response = await api.delete(`/${characterId}/music`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to delete music' };
    }
  },

  // ── Timeline events ────────────────────────────────────────────────────────

  getTimelineEvents: async (characterId) => {
    try {
      const response = await api.get(`/${characterId}/timeline-events`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to fetch timeline events' };
    }
  },

  createTimelineEvent: async (characterId, eventData) => {
    try {
      const response = await api.post(`/${characterId}/timeline-events`, eventData);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to create timeline event' };
    }
  },

  removeTimelineEvent: async (characterId, linkId) => {
    try {
      await api.delete(`/${characterId}/timeline-events/${linkId}`);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to remove timeline event' };
    }
  },

  // ── NPCs ───────────────────────────────────────────────────────────────────

  getCharacterNpcs: async (characterId) => {
    try {
      const response = await api.get(`/${characterId}/npcs`);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to fetch NPCs' };
    }
  },

  createCharacterNpc: async (characterId, npcData) => {
    try {
      const response = await api.post(`/${characterId}/npcs`, npcData);
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to create NPC' };
    }
  },

  removeCharacterNpc: async (characterId, linkId) => {
    try {
      await api.delete(`/${characterId}/npcs/${linkId}`);
      return { success: true };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to remove NPC' };
    }
  },

  // ── Rest ───────────────────────────────────────────────────────────────────

  // `optIns` is only meaningful for restType 'initiative': {characterId: [featureName]} for
  // features the player must CHOOSE to use (they cost a limited charge, so the backend ignores
  // them unless named here).
  applyRest: async (campaignId, restType, characterIds, optIns = null) => {
    try {
      const response = await api.post(`/campaign/${campaignId}/rest`, {
        rest_type: restType,
        character_ids: characterIds,
        ...(optIns ? { opt_ins: optIns } : {}),
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to apply rest' };
    }
  },

  // What a rest WOULD do, without doing it: the same endpoint with `dry_run`, so the dialog shows
  // the backend's own answer instead of a frontend prediction.
  previewRest: async (campaignId, restType, characterIds) => {
    try {
      const response = await api.post(`/campaign/${campaignId}/rest`, {
        rest_type: restType,
        character_ids: characterIds,
        dry_run: true,
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to preview rest' };
    }
  },

  /** Which of these characters have an initiative feature they must opt into, and is it still
   *  available. Read-only; the encounter page asks rather than mirroring the backend table. */
  getInitiativeOptions: async (campaignId, characterIds = []) => {
    try {
      const response = await api.get(`/campaign/${campaignId}/initiative-options`, {
        params: { character_ids: characterIds.join(',') },
      });
      return { success: true, data: response.data };
    } catch (error) {
      return { success: false, error: error.response?.data?.detail || 'Failed to load initiative options' };
    }
  },
};

export default characterService;

export const mapCharacterImageUrl = (path) => uploadUrl(path);
