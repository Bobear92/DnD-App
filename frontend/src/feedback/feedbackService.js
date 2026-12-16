import { createApiClient } from '@/lib/apiClient';
import { API_BASE } from '@/lib/api';

// Bug reports and suggestions (backend feedback/, docs/api.md). Sending is open to any logged-in user; reading and
// triage (the admin inbox) are `require_admin` on the server.
const JSON_HEADERS = { headers: { 'Content-Type': 'application/json' } };
const api = createApiClient(`${API_BASE}/feedback`, JSON_HEADERS);
const adminApi = createApiClient(`${API_BASE}/admin/feedback`, JSON_HEADERS);

/** The longest message the server accepts (FeedbackCreate.message); also the admin note's limit. */
export const MAX_MESSAGE = 5000;

/** Screenshot limits — the server's (feedback/schemas.py MAX_SCREENSHOTS, file_storage FEEDBACK_IMAGE). */
export const MAX_SCREENSHOTS = 3;
export const MAX_SCREENSHOT_BYTES = 5 * 1024 * 1024;
export const SCREENSHOT_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const feedbackService = {
  /** { kind: 'bug'|'suggestion', message, world_id, campaign_id, character_id, context } → the receipt { id, kind, created_at }. */
  submit: async (payload) => {
    const res = await api.post('', payload);
    return res.data;
  },

  /** The sender attaches one screenshot (JPEG/PNG/WebP, ≤ 5 MB) to the report they just sent; ≤ 3 per report. */
  addScreenshot: async (id, file) => {
    const form = new FormData();
    form.append('file', file);
    const res = await api.post(`/${id}/screenshots`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
    return res.data;
  },

  /** Admin: one report with its full snapshot (the list carries only `snapshot_summary`). */
  get: async (id) => {
    const res = await adminApi.get(`/${id}`);
    return res.data;
  },

  /** Admin: reports newest first. No status = everything not archived; 'new' | 'seen' | 'done' = only that status. */
  list: async (status = null) => {
    const res = await adminApi.get('', { params: status ? { status } : {} });
    return res.data;
  },

  /** Admin: { status?, admin_note? } → the updated report. */
  update: async (id, patch) => {
    const res = await adminApi.patch(`/${id}`, patch);
    return res.data;
  },

  /** Admin: deletes the report for good. */
  remove: async (id) => {
    await adminApi.delete(`/${id}`);
  },
};

export default feedbackService;
