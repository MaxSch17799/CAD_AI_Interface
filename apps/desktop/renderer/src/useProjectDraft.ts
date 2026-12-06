import { useState, type SetStateAction } from "react";

const read = (id: string) => {
  try {
    return id ? (localStorage.getItem("cad-draft:" + id) ?? "") : "";
  } catch {
    return "";
  }
};
/** Local-only unsent text, scoped to a project. No cloud or CAD operation. */
export function useProjectDraft(
  projectId: string,
): [string, (update: SetStateAction<string>) => void] {
  const [draft, setDraft] = useState({ projectId, value: read(projectId) });
  const value = draft.projectId === projectId ? draft.value : read(projectId);
  function setValue(update: SetStateAction<string>) {
    setDraft((current) => {
      const old =
        current.projectId === projectId ? current.value : read(projectId);
      const next = typeof update === "function" ? update(old) : update;
      try {
        if (projectId) {
          if (next) localStorage.setItem("cad-draft:" + projectId, next);
          else localStorage.removeItem("cad-draft:" + projectId);
        }
      } catch {
        /* A storage failure never prevents typing. */
      }
      return { projectId, value: next };
    });
  }
  return [value, setValue];
}
