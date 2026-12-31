import { createServer, type RequestListener } from 'node:http';
import type { AddressInfo } from 'node:net';

import { onTestFinished } from 'vitest';

export const KEY = `feedback_${'k'.repeat(43)}`;
export const TOKEN = `github_pat_${'t'.repeat(40)}`;

/** Names the real app sends on a report. None may ever reach the model. */
export const NAMES = {
  sender: 'SecretSender',
  world: 'SecretWorld',
  campaign: 'SecretCampaign',
  character: 'SecretCharacter',
  record: 'SecretRecord',
};

/** A report exactly as backend/feedback/schemas.py HelperReport sends it. */
export function appReport(overrides: Record<string, unknown> = {}) {
  return {
    id: 7,
    kind: 'bug',
    message: 'The map is upside down',
    status: 'new',
    created_at: '2026-12-28T10:00:00Z',
    page: '/campaigns/1/locations',
    app_version: 'sample',
    screen_size: '390x844',
    window_size: '390x844',
    browser: 'Sample browser',
    failed_requests: [],
    script_errors: [],
    record_type: 'npc',
    screenshot_count: 0,
    names: NAMES,
    ...overrides,
  };
}

/** A real HTTP server on this computer, closed when the test ends. Returns its address. */
export async function startFakeApp(handler: RequestListener): Promise<string> {
  const server = createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

export function json(status: number, body: unknown): RequestListener {
  return (_request, response) => {
    response.writeHead(status, { 'Content-Type': 'application/json' });
    response.end(JSON.stringify(body));
  };
}
