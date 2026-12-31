// One request with a time limit, shared by the app and GitHub clients. Both send a secret in a header, so neither may
// follow a redirect or pass on Node's own error, which can repeat a header.

/** A failure we wrote the words for. Only these messages may reach the model. */
export class KnownError extends Error {
  override name = 'KnownError';
  readonly kind: string;

  constructor(kind: string, message: string) {
    super(message);
    this.kind = kind;
  }
}

export interface Reply {
  status: number;
  headers: Headers;
  text: string;
}

/** The reply, whatever its status, or why there was none. A GET, or a POST when there is something to send. */
export async function send(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
  toSend?: object,
): Promise<Reply | 'timeout' | 'unreachable'> {
  const signal = AbortSignal.timeout(timeoutMs); // covers reading the reply, not only waiting for it to start
  try {
    const response = await fetch(url, {
      headers: toSend ? { ...headers, 'Content-Type': 'application/json' } : headers,
      redirect: 'manual',
      signal,
      ...(toSend && { method: 'POST', body: JSON.stringify(toSend) }),
    });
    return { status: response.status, headers: response.headers, text: await response.text() };
  } catch {
    return signal.aborted ? 'timeout' : 'unreachable';
  }
}

/** undefined when the text is not JSON. */
export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
