// The real built program, started the way Claude Code starts it, against a fake app. `npm test` builds it first.
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';

import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { expect, onTestFinished, test } from 'vitest';

import { appReport, json, KEY, NAMES, startFakeApp, TOKEN } from './fakeApp.js';

const PROGRAM = fileURLToPath(new URL('../dist/index.js', import.meta.url));

function run(env: Record<string, string>) {
  const child = spawn(process.execPath, [PROGRAM], { env: { ...process.env, ...env } });
  onTestFinished(() => void child.kill());
  const output = { stdout: '', stderr: '' };
  child.stdout.on('data', (data) => (output.stdout += data));
  child.stderr.on('data', (data) => (output.stderr += data));
  return { child, output };
}

test('a client can connect and list reports, and no name or key comes back', async () => {
  const url = await startFakeApp(json(200, [appReport()]));
  const client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [PROGRAM],
      env: { APP_URL: url, APP_FEEDBACK_KEY: KEY },
      stderr: 'ignore',
    }),
  );
  onTestFinished(() => client.close());

  const everything = JSON.stringify([await client.listTools(), await client.callTool({ name: 'list_feedback' })]);
  expect(everything).toContain('The map is upside down');
  for (const secret of [...Object.values(NAMES), KEY]) expect(everything).not.toContain(secret);
});

test('standard output carries only MCP messages, even when a call fails', async () => {
  const url = await startFakeApp(json(401, {}));
  const { child, output } = run({ APP_URL: url, APP_FEEDBACK_KEY: KEY });
  const send = (message: object) => child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  send({
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } },
  });
  send({ method: 'notifications/initialized' });
  send({ id: 2, method: 'tools/call', params: { name: 'list_feedback', arguments: {} } });
  await expect.poll(() => output.stdout, { timeout: 5000 }).toContain('"id":2');

  for (const line of output.stdout.trim().split('\n')) expect(JSON.parse(line)).toHaveProperty('jsonrpc', '2.0');
  expect(output.stderr).toContain('list_feedback failed: refused');
  expect(output.stdout + output.stderr).not.toContain(KEY);
});

test('the GitHub tools are there only when their settings are, and the token is never shown', async () => {
  const tools = async (github: Record<string, string>) => {
    const client = new Client({ name: 'test', version: '1.0.0' });
    const env = { APP_URL: 'http://localhost:8051', APP_FEEDBACK_KEY: KEY, ...github };
    await client.connect(
      new StdioClientTransport({ command: process.execPath, args: [PROGRAM], env, stderr: 'ignore' }),
    );
    onTestFinished(() => client.close());
    return (await client.listTools()).tools;
  };
  expect((await tools({})).map((t) => t.name)).toEqual(['list_feedback', 'get_feedback']);
  const withGithub = await tools({ GITHUB_REPO: 'someone/practice', GITHUB_TOKEN: TOKEN });
  expect(withGithub.map((t) => t.name)).toEqual(['list_feedback', 'get_feedback', 'find_issues', 'create_issue', 'mark_seen']);
  expect(JSON.stringify(withGithub)).not.toContain(TOKEN);
});

test('stops with a clear reason, and without the value, when a setting is wrong', async () => {
  const { child, output } = run({ APP_URL: 'https://evil.example', APP_FEEDBACK_KEY: KEY });
  const [code] = await once(child, 'close');
  expect(code).toBe(1);
  expect(output.stderr).toContain('cannot start: APP_URL must be');
  expect(output.stdout).toBe('');
  expect(output.stderr).not.toMatch(/evil|kkk/);
});
