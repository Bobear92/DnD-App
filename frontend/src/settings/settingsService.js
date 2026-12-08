import { createApiClient } from '@/lib/apiClient';
import { scopeApiPath } from '@/shared/contentScopePaths';
import { API_BASE } from '@/lib/api';

// Paths are built from a SCOPE (a campaign id, or a world): shared/contentScope.jsx.
const BASE_URL = `${API_BASE}/gm`;

const api = createApiClient(BASE_URL);

const settingsService = {
  // ── Calendar ──────────────────────────────────────────────────────────────

  getCalendar: async (scope) => {
    const res = await api.get(`/${scopeApiPath(scope)}/calendar`);
    return res.data;
  },

  createCalendar: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/calendar`, data);
    return res.data;
  },

  updateCalendar: async (scope, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/calendar`, data);
    return res.data;
  },

  // ── Seasons ───────────────────────────────────────────────────────────────

  createSeason: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/calendar/seasons`, data);
    return res.data;
  },

  updateSeason: async (scope, seasonId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/calendar/seasons/${seasonId}`, data);
    return res.data;
  },

  deleteSeason: async (scope, seasonId) => {
    await api.delete(`/${scopeApiPath(scope)}/calendar/seasons/${seasonId}`);
  },

  // ── Months ────────────────────────────────────────────────────────────────

  createMonth: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/calendar/months`, data);
    return res.data;
  },

  updateMonth: async (scope, monthId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/calendar/months/${monthId}`, data);
    return res.data;
  },

  deleteMonth: async (scope, monthId) => {
    await api.delete(`/${scopeApiPath(scope)}/calendar/months/${monthId}`);
  },

  // ── Weekdays ──────────────────────────────────────────────────────────────

  createWeekday: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/calendar/weekdays`, data);
    return res.data;
  },

  updateWeekday: async (scope, weekdayId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/calendar/weekdays/${weekdayId}`, data);
    return res.data;
  },

  deleteWeekday: async (scope, weekdayId) => {
    await api.delete(`/${scopeApiPath(scope)}/calendar/weekdays/${weekdayId}`);
  },

  // ── Eras ──────────────────────────────────────────────────────────────────

  createEra: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/calendar/eras`, data);
    return res.data;
  },

  updateEra: async (scope, eraId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/calendar/eras/${eraId}`, data);
    return res.data;
  },

  deleteEra: async (scope, eraId) => {
    await api.delete(`/${scopeApiPath(scope)}/calendar/eras/${eraId}`);
  },

  patchEraVisibility: async (scope, eraId, isVisible) => {
    const res = await api.patch(`/${scopeApiPath(scope)}/calendar/eras/${eraId}/visibility`, {
      is_visible_to_players: isVisible,
    });
    return res.data;
  },

  // ── Timeline Events ───────────────────────────────────────────────────────

  getEvents: async (scope) => {
    const res = await api.get(`/${scopeApiPath(scope)}/timeline`);
    return res.data;
  },

  createEvent: async (scope, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/timeline`, data);
    return res.data;
  },

  updateEvent: async (scope, eventId, data) => {
    const res = await api.put(`/${scopeApiPath(scope)}/timeline/${eventId}`, data);
    return res.data;
  },

  deleteEvent: async (scope, eventId) => {
    await api.delete(`/${scopeApiPath(scope)}/timeline/${eventId}`);
  },

  patchEventVisibility: async (scope, eventId, isVisible) => {
    const res = await api.patch(`/${scopeApiPath(scope)}/timeline/${eventId}/visibility`, {
      is_visible_to_players: isVisible,
    });
    return res.data;
  },

  // ── Event NPC Links ───────────────────────────────────────────────────────

  getEventNpcs: async (scope, eventId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/timeline/${eventId}/npcs`);
    return res.data;
  },

  addEventNpc: async (scope, eventId, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/timeline/${eventId}/npcs`, data);
    return res.data;
  },

  removeEventNpc: async (scope, eventId, linkId) => {
    await api.delete(`/${scopeApiPath(scope)}/timeline/${eventId}/npcs/${linkId}`);
  },

  // ── Event Location Links ──────────────────────────────────────────────────

  getEventLocations: async (scope, eventId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/timeline/${eventId}/locations`);
    return res.data;
  },

  addEventLocation: async (scope, eventId, data) => {
    const res = await api.post(`/${scopeApiPath(scope)}/timeline/${eventId}/locations`, data);
    return res.data;
  },

  removeEventLocation: async (scope, eventId, linkId) => {
    await api.delete(`/${scopeApiPath(scope)}/timeline/${eventId}/locations/${linkId}`);
  },

  getEventsForLocation: async (scope, locationId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/timeline?location_id=${locationId}`);
    return res.data;
  },

  getEventsForNpc: async (scope, npcId) => {
    const res = await api.get(`/${scopeApiPath(scope)}/timeline?npc_id=${npcId}`);
    return res.data;
  },
};

export default settingsService;
