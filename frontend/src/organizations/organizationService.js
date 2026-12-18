import { createApiClient } from '@/lib/apiClient';
import { scopeApiPath } from '@/shared/contentScopePaths';
import { API_BASE, uploadUrl } from '@/lib/api';

const api = createApiClient(`${API_BASE}/gm`);

// Paths are built from a SCOPE (a campaign id, or a world): shared/contentScope.jsx.
const base = (scope) => `/${scopeApiPath(scope)}/organizations`;

export const mapEmblemUrl = (imagePath) => uploadUrl(imagePath);

const organizationService = {
  getOrganizations: async (scope) => (await api.get(base(scope))).data,

  getOrganization: async (scope, id) => (await api.get(`${base(scope)}/${id}`)).data,

  createOrganization: async (scope, data) => (await api.post(base(scope), data)).data,

  updateOrganization: async (scope, id, data) => (await api.put(`${base(scope)}/${id}`, data)).data,

  deleteOrganization: async (scope, id) => { await api.delete(`${base(scope)}/${id}`); },

  uploadEmblem: async (scope, id, file) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`${base(scope)}/${id}/image`, form, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return res.data;
  },

  deleteEmblem: async (scope, id) => (await api.delete(`${base(scope)}/${id}/image`)).data,

  // The organizations a location or an event ('location' | 'timeline_event') is linked to. Links are made through
  // anchorService, from the organization.
  getLinkedOrganizations: async (scope, contentType, contentId) => (
    await api.get(`${base(scope)}/linked/${contentType}/${contentId}`)).data,

  // Members: the same row from both ends, an organization's members and a person's organizations.
  getMembers: async (scope, id) => (await api.get(`${base(scope)}/${id}/members`)).data,

  getMemberships: async (scope, personType, personId) => (
    await api.get(`${base(scope)}/memberships/${personType}/${personId}`)).data,

  addMember: async (scope, id, data) => (await api.post(`${base(scope)}/${id}/members`, data)).data,

  updateMember: async (scope, id, memberId, data) => (await api.put(`${base(scope)}/${id}/members/${memberId}`, data)).data,

  removeMember: async (scope, id, memberId) => { await api.delete(`${base(scope)}/${id}/members/${memberId}`); },

  reorderMembers: async (scope, id, memberIds) => (
    await api.put(`${base(scope)}/${id}/members/order`, { member_ids: memberIds })).data,
};

export default organizationService;
