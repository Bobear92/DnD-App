import { describe, it, expect, vi, beforeEach } from 'vitest';

const api = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn(), put: vi.fn(), delete: vi.fn() }));
vi.mock('@/lib/apiClient', () => ({ createApiClient: () => api }));

import organizationService from './organizationService';
import { worldScope } from '@/shared/contentScopePaths';

beforeEach(() => {
  vi.clearAllMocks();
  Object.values(api).forEach(fn => fn.mockResolvedValue({ data: { id: 7 } }));
});

describe('organizationService', () => {
  it.each([['3', '/campaigns/3/organizations'], [worldScope(5), '/worlds/5/organizations']])(
    'addresses the scope: %o', async (scope, base) => {
      await organizationService.getOrganizations(scope);
      expect(api.get).toHaveBeenCalledWith(base);
      await organizationService.getOrganization(scope, 7);
      expect(api.get).toHaveBeenCalledWith(`${base}/7`);
      await organizationService.createOrganization(scope, { name: 'A' });
      expect(api.post).toHaveBeenCalledWith(base, { name: 'A' });
      await organizationService.updateOrganization(scope, 7, { name: 'B' });
      expect(api.put).toHaveBeenCalledWith(`${base}/7`, { name: 'B' });
      await organizationService.deleteOrganization(scope, 7);
      expect(api.delete).toHaveBeenCalledWith(`${base}/7`);
    });

  it('reads the organizations of a location or an event', async () => {
    await organizationService.getLinkedOrganizations(worldScope(5), 'timeline_event', 9);
    expect(api.get).toHaveBeenCalledWith('/worlds/5/organizations/linked/timeline_event/9');
  });

  it('reads and manages members, from both ends', async () => {
    const base = '/campaigns/3/organizations';
    await organizationService.getMembers('3', 7);
    expect(api.get).toHaveBeenCalledWith(`${base}/7/members`);
    await organizationService.getMemberships('3', 'npc', 9);
    expect(api.get).toHaveBeenCalledWith(`${base}/memberships/npc/9`);
    await organizationService.addMember('3', 7, { person_type: 'npc', person_id: 9 });
    expect(api.post).toHaveBeenCalledWith(`${base}/7/members`, { person_type: 'npc', person_id: 9 });
    await organizationService.updateMember('3', 7, 1, { role: 'Spy' });
    expect(api.put).toHaveBeenCalledWith(`${base}/7/members/1`, { role: 'Spy' });
    await organizationService.reorderMembers('3', 7, [2, 1]);
    expect(api.put).toHaveBeenCalledWith(`${base}/7/members/order`, { member_ids: [2, 1] });
    await organizationService.removeMember('3', 7, 1);
    expect(api.delete).toHaveBeenCalledWith(`${base}/7/members/1`);
  });

  it('sends the emblem as a file and removes it', async () => {
    const file = new File(['x'], 'e.png', { type: 'image/png' });
    expect(await organizationService.uploadEmblem('3', 7, file)).toEqual({ id: 7 });
    const [url, form] = api.post.mock.calls[0];
    expect(url).toBe('/campaigns/3/organizations/7/image');
    expect(form.get('file')).toBeInstanceOf(File);
    await organizationService.deleteEmblem('3', 7);
    expect(api.delete).toHaveBeenCalledWith('/campaigns/3/organizations/7/image');
  });
});
