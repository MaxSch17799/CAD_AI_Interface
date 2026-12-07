import React, { useEffect, useState, type SetStateAction } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type { DesktopApi } from "../../../../packages/shared-types/src";
export type DraftAttachment = { id: string; name: string };
const read = (projectId: string): DraftAttachment[] => {
  try {
    const data = JSON.parse(
      localStorage.getItem("cad-view-draft:" + projectId) ?? "[]",
    );
    return Array.isArray(data)
      ? data
          .filter(
            (v) => typeof v?.id === "string" && typeof v?.name === "string",
          )
          .slice(0, 4)
      : [];
  } catch {
    return [];
  }
};
export function useModelAttachments(
  projectId: string,
): [DraftAttachment[], (value: SetStateAction<DraftAttachment[]>) => void] {
  const [draft, setDraft] = useState({ projectId, value: read(projectId) });
  const value = draft.projectId === projectId ? draft.value : read(projectId);
  return [
    value,
    (update) =>
      setDraft((old) => {
        const previous =
            old.projectId === projectId ? old.value : read(projectId),
          next = typeof update === "function" ? update(previous) : update;
        try {
          if (projectId)
            localStorage.setItem(
              "cad-view-draft:" + projectId,
              JSON.stringify(next),
            );
        } catch {
          /* Typing and references remain usable in memory. */
        }
        return { projectId, value: next };
      }),
  ];
}
export function ModelAttachmentPreview({
  api,
  projectId,
  assetId,
  close,
}: {
  api: DesktopApi;
  projectId: string;
  assetId: string;
  close: () => void;
}) {
  const [url, setUrl] = useState(""),
    [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void api
      .previewReference(projectId, assetId)
      .then((r) => {
        if (!active) return;
        if (!r.ok || !r.images?.[0])
          throw new Error(
            r.error?.message ?? "This model view is unavailable.",
          );
        setUrl(r.images[0].imageUrl);
      })
      .catch((e) => {
        if (active) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      active = false;
    };
  }, [projectId, assetId]);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className="dialog markup-dialog">
          <Dialog.Title>Attached model view</Dialog.Title>
          <Dialog.Description>
            Captured visual instructions. Native edits still require current
            geometry and the project’s CAD permissions.
          </Dialog.Description>
          {url ? (
            <img
              className="attached-view-preview"
              src={url}
              alt="Attached annotated model view"
            />
          ) : (
            <p role={error ? "alert" : "status"}>
              {error || "Loading captured view…"}
            </p>
          )}
          <button onClick={close}>Close view</button>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
