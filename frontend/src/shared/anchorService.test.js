import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: vi.fn(() => mockApi) }));

import { createApiClient } from '@/lib/apiClient';
import anchorService from './anchorService';

const CLIENT_URL = createApiClient.mock.calls[0][0];

beforeEach(() => vi.clearAllMocks());

describe('anchorService', () => {
  it('talks to /anchors through the shared api client', () => {
    expect(CLIENT_URL).toMatch(/\/anchors$/);
  });

  it('list reads the links of a starting point and type', async () => {
    mockApi.get.mockResolvedValue({ data: [{ id: 1 }] });
    expect(await anchorService.list('character', 4, 'location')).toEqual([{ id: 1 }]);
    expect(mockApi.get).toHaveBeenCalledWith('/character/4/location');
  });

  it('create posts the quick fields and the link description', async () => {
    mockApi.post.mockResolvedValue({ data: { id: 2 } });
    expect(await anchorService.create('npc', 7, 'location', { name: 'Millhaven' }, 'Born here')).toEqual({ id: 2 });
    expect(mockApi.post).toHaveBeenCalledWith('/npc/7/location', { name: 'Millhaven', link_description: 'Born here' });
  });

  it('create sends a blank link description as null', async () => {
    mockApi.post.mockResolvedValue({ data: {} });
    await anchorService.create('npc', 7, 'location', { name: 'X' }, '');
    expect(mockApi.post).toHaveBeenCalledWith('/npc/7/location', { name: 'X', link_description: null });
  });

  it('linkExisting posts the piece id', async () => {
    mockApi.post.mockResolvedValue({ data: { id: 3 } });
    await anchorService.linkExisting('character', 4, 'location', 9, 'Visited');
    expect(mockApi.post).toHaveBeenCalledWith('/character/4/location/existing',
      { content_id: 9, link_description: 'Visited' });
  });

  it('unlink deletes the link', async () => {
    mockApi.delete.mockResolvedValue({});
    await anchorService.unlink('character', 4, 'location', 3);
    expect(mockApi.delete).toHaveBeenCalledWith('/character/4/location/3');
  });
});
