import { useState } from "react";
import { Plus } from "lucide-react";
import type { User } from "@uptimehmi/model/protocol.ts";
import { NewProject } from "./NewProject.tsx";
import type { ProjectList } from "./useProjects.ts";

type Props = { projects: ProjectList; user: User; onCreated?: () => void };

/** The button that makes a project, with its window. */
export function CreateProject({ projects, user, onCreated }: Props) {
  const { error, clearError, act, disabled } = projects;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        className="btn primary"
        disabled={disabled}
        onClick={() => {
          clearError();
          setOpen(true);
        }}
      >
        <Plus />
        New project
      </button>
      {open && (
        <NewProject
          disabled={disabled}
          error={error}
          canChooseFolder={user.role === "admin" || !!user.local}
          onCreate={(command) =>
            void act(command).then((accepted) => {
              if (!accepted) return;
              setOpen(false);
              onCreated?.();
            })
          }
          onClose={() => {
            setOpen(false);
            clearError();
          }}
        />
      )}
    </>
  );
}
