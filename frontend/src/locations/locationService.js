import { createApiClient } from '@/lib/apiClient';
import { isWorldScope, scopeApiPath } from '@/shared/contentScopePaths';
import { API_BASE, uploadUrl } from '@/lib/api';

// Paths are built from a SCOPE (a campaign id, or a world): shared/contentScope.jsx.
const BASE_URL = `${API_BASE}/gm`;

const api = createApiClient(BASE_URL);

export function mapImageUrl(imagePath) {
  return uploadUrl(imagePath);
}

const locationService = {
  // Locations CRUD
  getLocations: async (scope) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations`);
    return res.data;
  },

  getLocation: async (scope, locationId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations/${locationId}`);
    return res.data;
  },

  createLocation: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/locations`, data);
    return res.data;
  },

  updateLocation: async (scope, locationId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/locations/${locationId}`, data);
    return res.data;
  },

  deleteLocation: async (scope, locationId) => {
    await api.delete(`/${scopeApiPath(scope)}/locations/${locationId}`);
  },

  toggleLocationVisibility: async (scope, locationId) => {
    const res = await api.patch(`/${scopeApiPath(scope)}/locations/${locationId}/visibility`);
    return res.data;
  },

  // Maps
  getMaps: async (scope, locationId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations/${locationId}/maps`);
    return res.data;
  },

  uploadMap: async (scope, locationId, name, file) => {
    const form = new FormData();
    form.append('name', name);
    form.append('file', file);
    const res = await api.post(`/${scopeApiPath(scope)}/locations/${locationId}/maps`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteMap: async (scope, locationId, mapId) => {
    await api.delete(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}`);
  },

  toggleMapVisibility: async (scope, locationId, mapId) => {
    const res = await api.patch(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}/visibility`);
    return res.data;
  },

  // Pins
  getPins: async (scope, locationId, mapId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}/pins`);
    return res.data;
  },

  createPin: async (scope, locationId, mapId, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}/pins`, data);
    return res.data;
  },

  updatePin: async (scope, locationId, mapId, pinId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}/pins/${pinId}`, data);
    return res.data;
  },

  deletePin: async (scope, locationId, mapId, pinId) => {
    await api.delete(`/${scopeApiPath(scope)}/locations/${locationId}/maps/${mapId}/pins/${pinId}`);
  },

  // Location NPCs
  getLocationNpcs: async (scope, locationId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations/${locationId}/npcs`);
    return res.data;
  },

  addLocationNpc: async (scope, locationId, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/locations/${locationId}/npcs`, data);
    return res.data;
  },

  removeLocationNpc: async (scope, locationId, lnId) => {
    await api.delete(`/${scopeApiPath(scope)}/locations/${locationId}/npcs/${lnId}`);
  },

  getCampaignNpcs: async (scope) => {
    const res = await api.get(isWorldScope(scope) ? `/campaigns/npcs/world/${scope.id}` : `/campaigns/npcs/campaign/${scope}`);
    return res.data;
  },

  // Relationships
  getRelationships: async (scope, locationId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/locations/${locationId}/relationships`);
    return res.data;
  },

  createRelationship: async (scope, locationId, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/locations/${locationId}/relationships`, data);
    return res.data;
  },

  deleteRelationship: async (scope, locationId, relId) => {
    await api.delete(`/${scopeApiPath(scope)}/locations/${locationId}/relationships/${relId}`);
  },
};

export default locationService;
