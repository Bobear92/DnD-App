import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: vi.fn(() => mockApi) }));

import { createApiClient } from '@/lib/apiClient';
import revealService from './revealService';

const CLIENT_URL = createApiClient.mock.calls[0][0];

beforeEach(() => vi.clearAllMocks());

describe('revealService', () => {
  it('talks to /gm/worlds through the shared api client', () => {
    expect(CLIENT_URL).toMatch(/\/gm\/worlds$/);
  });

  it('getGrants reads a piece\'s grants on its world', async () => {
    mockApi.get.mockResolvedValue({ data: { grants: [] } });
    expect(await revealService.getGrants(5, 'npc', 9)).toEqual({ grants: [] });
    expect(mockApi.get).toHaveBeenCalledWith('/5/grants/npc/9');
  });

  it('setGrant puts one grantee\'s piece + sections and returns the new grants', async () => {
    mockApi.put.mockResolvedValue({ data: { grants: [{ grantee_id: 3 }] } });
    const result = await revealService.setGrant(5, 'npc', 9, {
      grantee_type: 'campaign', grantee_id: 3, piece: true, sections: ['identity'], extra: 'dropped',
    });
    expect(mockApi.put).toHaveBeenCalledWith('/5/grants/npc/9', {
      grantee_type: 'campaign', grantee_id: 3, piece: true, sections: ['identity'],
    });
    expect(result.grants[0].grantee_id).toBe(3);
  });

  it('getGrantees lists the world\'s campaigns and players', async () => {
    mockApi.get.mockResolvedValue({ data: { campaigns: [], players: [] } });
    await revealService.getGrantees(5);
    expect(mockApi.get).toHaveBeenCalledWith('/5/grantees');
  });

  it('getGrantees given a piece asks for its grantees (a session: only its own campaign and players)', async () => {
    mockApi.get.mockResolvedValue({ data: { campaigns: [], players: [] } });
    await revealService.getGrantees(5, 'session', 12);
    expect(mockApi.get).toHaveBeenCalledWith('/5/grantees', { params: { content_type: 'session', content_id: 12 } });
  });

  it('setGrant sends can_edit only when giving edit rights', async () => {
    mockApi.put.mockResolvedValue({ data: { grants: [] } });
    await revealService.setGrant(5, 'npc', 9, {
      grantee_type: 'user', grantee_id: 7, piece: true, sections: [], can_edit: true,
    });
    expect(mockApi.put).toHaveBeenCalledWith('/5/grants/npc/9', {
      grantee_type: 'user', grantee_id: 7, piece: true, sections: [], can_edit: true,
    });
  });

  it('getRevisions reads a piece\'s history on its world', async () => {
    mockApi.get.mockResolvedValue({ data: [{ id: 1 }] });
    expect(await revealService.getRevisions(5, 'npc', 9)).toEqual([{ id: 1 }]);
    expect(mockApi.get).toHaveBeenCalledWith('/5/revisions/npc/9');
  });

  it('restoreRevision posts the restore and returns the history', async () => {
    mockApi.post.mockResolvedValue({ data: [{ id: 2 }] });
    expect(await revealService.restoreRevision(5, 'npc', 9, 1)).toEqual([{ id: 2 }]);
    expect(mockApi.post).toHaveBeenCalledWith('/5/revisions/npc/9/1/restore');
  });
});
