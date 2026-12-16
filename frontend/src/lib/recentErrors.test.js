import { describe, it, expect, beforeEach } from 'vitest';
import {
  RECENT_LIMIT, _resetRecentErrors, installErrorCapture, recentErrors, recordError, recordFailedRequest,
} from './recentErrors';
import { createApiClient } from './apiClient';

const failed = (n, extra = {}) => ({
  config: { method: 'get', baseURL: 'http://localhost:8000/api/x', url: `/${n}?secret=1`, data: '{"password":"p"}' },
  response: { status: 404, data: { detail: 'nope' } },
  ...extra,
});

describe('recentErrors', () => {
  beforeEach(() => _resetRecentErrors());

  it('keeps only the last RECENT_LIMIT of each, oldest first', () => {
    for (let n = 1; n <= RECENT_LIMIT + 5; n += 1) {
      recordFailedRequest(failed(n));
      recordError(new Error(`e${n}`));
    }
    const { failed_requests: reqs, errors } = recentErrors();
    expect(reqs).toHaveLength(RECENT_LIMIT);
    expect(errors).toHaveLength(RECENT_LIMIT);
    expect(reqs[0].path).toBe('/api/x/6');
    expect(reqs.at(-1).path).toBe(`/api/x/${RECENT_LIMIT + 5}`);
    expect(errors.at(-1).message).toBe(`Error: e${RECENT_LIMIT + 5}`);
  });

  it('records method, path, status and time — never a body or the query string', () => {
    recordFailedRequest(failed(1));
    const [entry] = recentErrors().failed_requests;
    expect(entry).toMatchObject({ method: 'GET', path: '/api/x/1', status: 404, code: null });
    expect(JSON.stringify(entry)).not.toMatch(/password|secret|nope/);
  });

  it('marks a call that never got a response', () => {
    recordFailedRequest({ config: { method: 'post', url: '/api/y' }, code: 'ERR_NETWORK' });
    expect(recentErrors().failed_requests[0]).toMatchObject({ method: 'POST', status: null, code: 'ERR_NETWORK' });
  });

  it('clips a long message', () => {
    recordError('x'.repeat(1000));
    expect(recentErrors().errors[0].message.length).toBeLessThan(400);
  });

  it('returns copies, so a caller cannot change the buffer', () => {
    recordError('one');
    recentErrors().errors.push({});
    expect(recentErrors().errors).toHaveLength(1);
  });

  it('captures uncaught errors and rejected promises once installed — once, however often installed', () => {
    const target = new EventTarget();
    installErrorCapture(target);
    installErrorCapture(target);
    const err = new Event('error');
    err.error = new TypeError('bad');
    target.dispatchEvent(err);
    const rej = new Event('unhandledrejection');
    rej.reason = new Error('rejected');
    target.dispatchEvent(rej);
    expect(recentErrors().errors.map((e) => [e.source, e.message])).toEqual([
      ['window', 'TypeError: bad'], ['promise', 'Error: rejected'],
    ]);
  });

  it('the shared api client records its failed calls', async () => {
    const client = createApiClient('http://localhost:8000/api/z');
    client.defaults.adapter = (config) => Promise.reject(Object.assign(new Error('fail'), {
      config, response: { status: 500, config },
    }));
    await expect(client.delete('/7')).rejects.toThrow();
    expect(recentErrors().failed_requests).toEqual([expect.objectContaining({ method: 'DELETE', path: '/api/z/7', status: 500 })]);
  });
});
