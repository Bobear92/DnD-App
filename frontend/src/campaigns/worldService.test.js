import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockApi = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: vi.fn(() => mockApi) }));

import { createApiClient } from '@/lib/apiClient';
import worldService from './worldService';

// Captured before beforeEach's clearAllMocks wipes the module-load call.
const CLIENT_URL = createApiClient.mock.calls[0][0];

beforeEach(() => vi.clearAllMocks());

describe('worldService', () => {
  it('talks to /gm/worlds through the shared api client', () => {
    expect(CLIENT_URL).toMatch(/\/gm\/worlds$/);
  });

  it('getWorlds returns the list', async () => {
    mockApi.get.mockResolvedValue({ data: [{ id: 1, name: 'Yaara', campaigns: [] }] });
    const result = await worldService.getWorlds();
    expect(mockApi.get).toHaveBeenCalledWith('');
    expect(result).toEqual({ success: true, data: [{ id: 1, name: 'Yaara', campaigns: [] }] });
  });

  it('getWorld reads one world by id', async () => {
    mockApi.get.mockResolvedValue({ data: { id: 5, name: 'Yaara' } });
    expect(await worldService.getWorld(5)).toEqual({ success: true, data: { id: 5, name: 'Yaara' } });
    expect(mockApi.get).toHaveBeenCalledWith('/5');
  });

  it('createWorld posts the form', async () => {
    mockApi.post.mockResolvedValue({ data: { id: 2 } });
    const result = await worldService.createWorld({ name: 'Yaara', description: null });
    expect(mockApi.post).toHaveBeenCalledWith('', { name: 'Yaara', description: null });
    expect(result.success).toBe(true);
  });

  it('updateWorld puts to the world id', async () => {
    mockApi.put.mockResolvedValue({ data: { id: 2, name: 'Yaara Prime' } });
    await worldService.updateWorld(2, { name: 'Yaara Prime' });
    expect(mockApi.put).toHaveBeenCalledWith('/2', { name: 'Yaara Prime' });
  });

  it('deleteWorld deletes by id and sends the typed name', async () => {
    mockApi.delete.mockResolvedValue({});
    expect(await worldService.deleteWorld(2, 'Yaara')).toEqual({ success: true });
    expect(mockApi.delete).toHaveBeenCalledWith('/2', { params: { confirm_name: 'Yaara' } });
  });

  it('getDeletePreview reads the counts', async () => {
    mockApi.get.mockResolvedValue({ data: { name: 'Yaara', campaigns: 1 } });
    expect(await worldService.getDeletePreview(2)).toEqual({ success: true, data: { name: 'Yaara', campaigns: 1 } });
    expect(mockApi.get).toHaveBeenCalledWith('/2/delete-preview');
  });

  it('surfaces the API detail on failure', async () => {
    mockApi.delete.mockRejectedValue({ response: { data: { detail: 'Delete this world\'s campaigns first' } } });
    expect(await worldService.deleteWorld(2)).toEqual({
      success: false, error: 'Delete this world\'s campaigns first',
    });
  });

  it('falls back to a generic message without a detail', async () => {
    mockApi.get.mockRejectedValue(new Error('offline'));
    expect(await worldService.getWorlds()).toEqual({ success: false, error: 'Failed to load worlds' });
  });
});
