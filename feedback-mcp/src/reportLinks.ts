// Which feedback reports an issue covers, kept in a hidden comment at the end of the issue's own text. That makes the
// issue list the record of what create_issue has filed. A report linked to an older issue with mark_seen is not in it.

const LINKS = /<!-- feedback-reports: (\d+(?:, \d+)*) -->/g;

export function addReportLinks(body: string, reportIds: number[]): string {
  return `${body}\n\n<!-- feedback-reports: ${reportIds.join(', ')} -->`;
}

export function linkedReports(body: string): number[] {
  return [...body.matchAll(LINKS)].flatMap((match) => match[1]!.split(', ').map(Number));
}

export function withoutReportLinks(body: string): string {
  return body.replace(LINKS, '').trimEnd();
}
