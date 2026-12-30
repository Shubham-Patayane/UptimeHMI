import { Empty } from "../../components/Empty.tsx";
import { ErrorText } from "../../components/ErrorText.tsx";
import type { ProjectList } from "./useProjects.ts";

/** Why the list of projects is missing or old, or that it is still on its way. */
export function ProjectsNotice({ projects: { items, failure } }: { projects: ProjectList }) {
  if (failure)
    return (
      <ErrorText as="div" banner>
        {items && "Status unavailable · retrying. "}
        {failure}
      </ErrorText>
    );
  return items ? null : <Empty>Checking projects…</Empty>;
}
