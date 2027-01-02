import { Client, InMemoryTransport } from '@modelcontextprotocol/client';
import { onTestFinished } from 'vitest';

import type { AppClient } from '../src/appClient.js';
import { createIssueCreator } from '../src/createIssue.js';
import type { GithubClient } from '../src/githubClient.js';
import { createServer } from '../src/server.js';

const unexpectedCall = async () => {
  throw new Error('the test did not expect this call');
};

/** A client connected to our server, closed when the test ends. Give only the app calls the test needs. */
export async function connectTo(app: Partial<AppClient>, givenGithub?: Partial<GithubClient>) {
  const fullApp: AppClient = {
    listReports: unexpectedCall,
    getReport: unexpectedCall,
    getReportNames: unexpectedCall,
    listReportNames: unexpectedCall,
    markSeen: unexpectedCall,
    ...app,
  };
  const githubClient = givenGithub && {
    repo: 'someone/practice',
    listIssues: unexpectedCall,
    checkIssue: unexpectedCall,
    createIssue: unexpectedCall,
    ...givenGithub,
  };
  const github = githubClient && { client: githubClient, createIssue: createIssueCreator(fullApp, githubClient, 1) };
  const client = new Client({ name: 'test', version: '1.0.0' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createServer(fullApp, github).connect(serverSide);
  await client.connect(clientSide);
  onTestFinished(() => client.close());

  const call = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await client.callTool({ name, arguments: args });
    const [block] = result.content;
    return { text: block?.type === 'text' ? block.text : '', isError: result.isError ?? false };
  };
  return { client, call };
}
