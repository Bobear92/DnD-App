import { createApiClient } from '@/lib/apiClient';
import { API_BASE } from '@/lib/api';

// World content made from / linked to a STARTING POINT — a character, or an NPC or organization the reader can edit
// (backend gm/worlds/anchors.py; docs/systems/worlds-and-visibility.md). One path for every starting point and every
// content type: `anchorType` is 'character' | 'npc' | 'organization', `contentType` 'location' | 'timeline_event' | 'npc'
// (an organization's NPCs are its members: organizationService).
// Each item: { id (the link), content_type, content_id, name, summary, description, can_edit, can_unlink,
// unlink_deletes }.
const api = createApiClient(`${API_BASE}/anchors`, { headers: { 'Content-Type': 'application/json' } });

const path = (anchorType, anchorId, contentType) => `/${anchorType}/${anchorId}/${contentType}`;

const anchorService = {
  /** What is linked to the starting point — only what the reader can see. */
  list: async (anchorType, anchorId, contentType) => {
    const res = await api.get(path(anchorType, anchorId, contentType));
    return res.data;
  },

  /** Quick create: only the type's quick fields (a location: { name }; an event: { title, era_id, year }) and how it is linked. Returns the new link. */
  create: async (anchorType, anchorId, contentType, fields, linkDescription) => {
    const res = await api.post(path(anchorType, anchorId, contentType), {
      ...fields, link_description: linkDescription || null,
    });
    return res.data;
  },

  /** Link a piece the reader can already see. Grants nothing. */
  linkExisting: async (anchorType, anchorId, contentType, contentId, linkDescription) => {
    const res = await api.post(`${path(anchorType, anchorId, contentType)}/existing`, {
      content_id: contentId, link_description: linkDescription || null,
    });
    return res.data;
  },

  /** Remove a link (never the piece). */
  unlink: async (anchorType, anchorId, contentType, linkId) => {
    await api.delete(`${path(anchorType, anchorId, contentType)}/${linkId}`);
  },
};

export default anchorService;
