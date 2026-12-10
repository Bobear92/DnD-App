import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: vi.fn(() => mockApi) }));

import campaignService from './campaignService';

beforeEach(() => vi.clearAllMocks());

describe('campaignService — deleting a campaign', () => {
  it('getDeletePreview reads the counts the confirm dialog shows', async () => {
    const preview = { name: 'Doomed', characters: 2, players: 1, session_notes: 3, encounters: 0, homebrew: 1, player_grants: 0 };
    mockApi.get.mockResolvedValue({ data: preview });
    expect(await campaignService.getDeletePreview(7)).toEqual({ success: true, data: preview });
    expect(mockApi.get).toHaveBeenCalledWith('/7/delete-preview');
  });

  it('deleteCampaign sends the typed name for the server to check', async () => {
    mockApi.delete.mockResolvedValue({ data: undefined });
    expect((await campaignService.deleteCampaign(7, 'Doomed')).success).toBe(true);
    expect(mockApi.delete).toHaveBeenCalledWith('/7', { params: { confirm_name: 'Doomed' } });
  });

  it('surfaces the server detail when the name does not match', async () => {
    mockApi.delete.mockRejectedValue({ response: { data: { detail: "Type the campaign's name exactly to delete it" } } });
    expect(await campaignService.deleteCampaign(7, 'nope')).toEqual({
      success: false, error: "Type the campaign's name exactly to delete it",
    });
  });
});
