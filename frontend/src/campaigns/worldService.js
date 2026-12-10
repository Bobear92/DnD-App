import { createApiClient } from '@/lib/apiClient';
import { API_BASE } from '@/lib/api';

// A GM's world (e.g. "Yaara") holds many campaigns and owns the shared content (NPCs, locations, calendar, timeline).
// Each world comes back with the campaigns the current user can enter. See docs/tickets/world-vs-campaign.md.
const api = createApiClient(`${API_BASE}/gm/worlds`, { headers: { 'Content-Type': 'application/json' } });

const fail = (error, fallback) => ({ success: false, error: error.response?.data?.detail || fallback });

const worldService = {
  getWorlds: async () => {
    try {
      const response = await api.get('');
      return { success: true, data: response.data };
    } catch (error) {
      return fail(error, 'Failed to load worlds');
    }
  },

  getWorld: async (worldId) => {
    try {
      const response = await api.get(`/${worldId}`);
      return { success: true, data: response.data };
    } catch (error) {
      return fail(error, 'Failed to load world');
    }
  },

  createWorld: async (data) => {
    try {
      const response = await api.post('', data);
      return { success: true, data: response.data };
    } catch (error) {
      return fail(error, 'Failed to create world');
    }
  },

  updateWorld: async (worldId, data) => {
    try {
      const response = await api.put(`/${worldId}`, data);
      return { success: true, data: response.data };
    } catch (error) {
      return fail(error, 'Failed to update world');
    }
  },

  // What deleting a world would take with it; `campaigns` > 0 means it cannot be deleted yet (GM only).
  getDeletePreview: async (worldId) => {
    try {
      const response = await api.get(`/${worldId}/delete-preview`);
      return { success: true, data: response.data };
    } catch (error) {
      return fail(error, 'Failed to load what would be deleted');
    }
  },

  // Delete an empty world (GM only). The server checks the typed name too.
  deleteWorld: async (worldId, confirmName) => {
    try {
      await api.delete(`/${worldId}`, { params: { confirm_name: confirmName } });
      return { success: true };
    } catch (error) {
      return fail(error, 'Failed to delete world');
    }
  },
};

export default worldService;
