import { createApiClient } from '@/lib/apiClient';
import { isWorldScope } from '@/shared/contentScopePaths';
import { API_BASE, uploadUrl } from '@/lib/api';

const BASE_URL = `${API_BASE}/gm/campaigns`;

const api = createApiClient(BASE_URL);

export function mapNpcImageUrl(imagePath) {
  return uploadUrl(imagePath);
}

const npcService = {
  // scope: a campaign id or a world (shared/contentScope.jsx)
  getNpcs: async (scope) => {
    const res = await api.get(isWorldScope(scope) ? `/npcs/world/${scope.id}` : `/npcs/campaign/${scope}`);
    return res.data;
  },

  getNpc: async (npcId) => {
    const res = await api.get(`/npcs/${npcId}`);
    return res.data;
  },

  createNpc: async (data) => {
    const res = await api.post('/npcs', data);
    return res.data;
  },

  updateNpc: async (npcId, data) => {
    const res = await api.put(`/npcs/${npcId}`, data);
    return res.data;
  },

  deleteNpc: async (npcId) => {
    await api.delete(`/npcs/${npcId}`);
  },

  toggleVisibility: async (npcId) => {
    const res = await api.patch(`/npcs/${npcId}/visibility`);
    return res.data;
  },

  uploadImage: async (npcId, file) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`/npcs/${npcId}/image`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteImage: async (npcId) => {
    const res = await api.delete(`/npcs/${npcId}/image`);
    return res.data;
  },

  uploadMusic: async (npcId, file) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`/npcs/${npcId}/music`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteMusic: async (npcId) => {
    const res = await api.delete(`/npcs/${npcId}/music`);
    return res.data;
  },

  // NPC-to-NPC relationships
  getRelationships: async (npcId) => {
    const res = await api.get(`/npcs/${npcId}/relationships`);
    return res.data;
  },

  createRelationship: async (npcId, data) => {
    const res = await api.post(`/npcs/${npcId}/relationships`, data);
    return res.data;
  },

  deleteRelationship: async (npcId, relId) => {
    await api.delete(`/npcs/${npcId}/relationships/${relId}`);
  },

  // NPC-to-player relationships
  getPlayerRelationships: async (npcId) => {
    const res = await api.get(`/npcs/${npcId}/player-relationships`);
    return res.data;
  },

  createPlayerRelationship: async (npcId, data) => {
    const res = await api.post(`/npcs/${npcId}/player-relationships`, data);
    return res.data;
  },

  deletePlayerRelationship: async (npcId, relId) => {
    await api.delete(`/npcs/${npcId}/player-relationships/${relId}`);
  },

  // Campaign helpers
  getCampaignDetails: async (campaignId) => {
    const res = await api.get(`/${campaignId}`);
    return res.data;
  },
};

export default npcService;
