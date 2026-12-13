// A run's record, as the app serves it (story 23): the result documents the server read from the lake, at
// /record/<run's folder>/<document>. The run's folder is its checkout-relative path (row.dir). Records are no longer
// on a repository host, so links stay in the app.
import type { Row } from "./types.ts";

export const RECORD_ROUTE = "/record/";

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");

/** The address of a run's record (the list of its documents), or of one document below the run's folder. */
export function recordHref(dir: string, file?: string): string {
  return `${RECORD_ROUTE}${encodePath(dir)}/${file ? encodePath(file) : ""}`;
}

/** The review page opened on this run (the gallery matches it by setup and run), and on one story when given
 * one: the review page preselects it, with the run's other finished stories there too. Shared by the page's judge
 * links and the MCP endpoint's (server/mcpTools.ts), so both open the same address.
 *
 * The app reads the run from the QUERY and the story from the HASH ("#story=2": placeFromHash in its player.js),
 * so the story goes after the "#". Put in the query it is never read and the link opens at the first story. */
export function judgeLink(url: string, row: Pick<Row, "stack" | "runId">, story?: string): string {
  const query = new URLSearchParams({ setup: row.stack, run: row.runId });
  return `${url}?${query}${story ? `#story=${encodeURIComponent(story)}` : ""}`;
}
