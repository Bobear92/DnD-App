import type { CallToolResult } from '@modelcontextprotocol/server';

import { AppError } from './appClient.js';
import { log } from './log.js';

/** Run a tool and turn its text, or its failure, into a reply for the model. */
export async function toolResult(name: string, run: () => Promise<string>): Promise<CallToolResult> {
  try {
    return { content: [{ type: 'text', text: await run() }] };
  } catch (error) {
    const known = error instanceof AppError;
    // Only our own wording goes out: the text of any other error is not ours to vouch for.
    log(`${name} failed: ${known ? error.kind : 'unexpected error'}`);
    const text = known ? error.message : 'The helper hit an unexpected problem.';
    return { content: [{ type: 'text', text }], isError: true };
  }
}
