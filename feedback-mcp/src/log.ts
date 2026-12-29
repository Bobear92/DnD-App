/** Log to standard error. Standard output carries the MCP messages, so one console.log would break the connection. */
export function log(message: string): void {
  console.error(`[feedback-mcp] ${message}`);
}
