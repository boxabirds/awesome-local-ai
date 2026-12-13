import type { Row, Story } from "../../shared/types.ts";
import { judgeLink } from "../../shared/recordLinks.ts";

export { judgeLink };

interface Props { row: Row; url: string }

/** The way to judging, once the run can be judged (Row.judgeReady); nothing before. */
export function JudgeCell({ row, url }: Props) {
  if (!row.judgeReady) return null;
  return <a className="ready" href={judgeLink(url, row)} target="_blank" rel="noopener">Judge →</a>;
}

/** The same for one story, once that story has a record and the run has its workspace history (Story.judgeReady).
 * Weaker than the run's gate on purpose: a finished story of a running run can be judged. */
export function StoryJudgeLink({ row, url, story }: Props & { story: Pick<Story, "id" | "judgeReady"> }) {
  if (!story.judgeReady) return null;
  return (
    <a className="story-judge" href={judgeLink(url, row, story.id)} target="_blank" rel="noopener"
       data-tip={`Judge story ${story.id} of this run`}>Judge</a>
  );
}
