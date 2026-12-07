import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type {
  ViewportMarkupInput,
  ProjectReference,
} from "../../../../packages/shared-types/src";

type Point = [number, number];
type Mark = {
  kind: "pen" | "arrow" | "rectangle" | "text";
  points: Point[];
  text?: string;
};
export function ModelMarkupEditor({
  capture,
  save,
  close,
  attached,
}: {
  capture: ViewportMarkupInput;
  save: (input: ViewportMarkupInput) => Promise<ProjectReference>;
  close: () => void;
  attached: (reference: ProjectReference) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null),
    image = useRef<HTMLImageElement | null>(null),
    mounted = useRef(true),
    savingRef = useRef(false);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const [marks, setMarks] = useState<Mark[]>([]),
    [draft, setDraft] = useState<Mark>(),
    [tool, setTool] = useState<Mark["kind"]>("pen"),
    [label, setLabel] = useState(""),
    [note, setNote] = useState(""),
    [ready, setReady] = useState(false),
    [saving, setSaving] = useState(false),
    [error, setError] = useState("");
  const current = useRef<Mark | undefined>(undefined),
    pointCount = marks.reduce((n, m) => n + m.points.length, 0);
  useEffect(() => {
    let active = true;
    const img = new Image();
    img.onload = () => {
      if (active) {
        image.current = img;
        setReady(true);
      }
    };
    img.onerror = () => {
      if (active)
        setError(
          "The captured view could not be decoded. Close and capture again.",
        );
    };
    img.src = capture.pngDataUrl;
    return () => {
      active = false;
      image.current = null;
    };
  }, [capture]);
  useEffect(() => {
    const node = canvas.current,
      img = image.current;
    if (!node || !img || !ready) return;
    node.width = img.width;
    node.height = img.height;
    const ctx = node.getContext("2d")!;
    ctx.drawImage(img, 0, 0);
    const scale = Math.max(1, node.width / 900);
    ctx.lineWidth = 3 * scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const mark of [...marks, ...(draft ? [draft] : [])]) {
      const points = mark.points.map(
        (p) => [p[0] * node.width, p[1] * node.height] as Point,
      );
      const a = points[0]!,
        b = points.at(-1)!;
      ctx.strokeStyle = "#ffc46a";
      ctx.fillStyle = "#ffc46a";
      if (mark.kind === "text") {
        ctx.font = `600 ${18 * scale}px sans-serif`;
        ctx.textBaseline = "top";
        const text = mark.text ?? "";
        const width = Math.min(
          node.width - a[0],
          ctx.measureText(text).width + 12 * scale,
        );
        ctx.fillStyle = "rgba(12,20,28,.9)";
        ctx.fillRect(a[0], a[1], width, 26 * scale);
        ctx.fillStyle = "#ffc46a";
        ctx.fillText(
          text,
          a[0] + 5 * scale,
          a[1] + 3 * scale,
          Math.max(1, width - 8 * scale),
        );
      } else if (mark.kind === "rectangle")
        ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]);
      else {
        ctx.beginPath();
        ctx.moveTo(...a);
        for (const p of points.slice(1)) ctx.lineTo(...p);
        ctx.stroke();
        if (mark.kind === "arrow" && Math.hypot(b[0] - a[0], b[1] - a[1]) > 1) {
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
          ctx.beginPath();
          ctx.moveTo(...b);
          ctx.lineTo(
            b[0] - 15 * scale * Math.cos(angle - 0.45),
            b[1] - 15 * scale * Math.sin(angle - 0.45),
          );
          ctx.moveTo(...b);
          ctx.lineTo(
            b[0] - 15 * scale * Math.cos(angle + 0.45),
            b[1] - 15 * scale * Math.sin(angle + 0.45),
          );
          ctx.stroke();
        }
      }
    }
  }, [ready, marks, draft]);
  function point(e: React.PointerEvent): Point {
    const r = e.currentTarget.getBoundingClientRect();
    return [
      Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)),
      Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)),
    ];
  }
  function finish() {
    const mark = current.current;
    if (mark) setMarks((m) => [...m, mark]);
    current.current = undefined;
    setDraft(undefined);
  }
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content
          className="dialog markup-dialog"
          onEscapeKeyDown={(e) => {
            if (saving) e.preventDefault();
          }}
        >
          <Dialog.Title>Annotate model view</Dialog.Title>
          <Dialog.Description>
            Draw instructions on this frozen view. These marks are visual
            references; native sketches use dimensions and CAD approval.
          </Dialog.Description>
          <div
            className="markup-tools"
            role="toolbar"
            aria-label="Markup tools"
          >
            {(["pen", "arrow", "rectangle", "text"] as const).map((kind) => (
              <button
                key={kind}
                aria-pressed={tool === kind}
                disabled={saving}
                onClick={() => setTool(kind)}
              >
                {kind === "pen"
                  ? "Freehand"
                  : kind[0]!.toUpperCase() + kind.slice(1)}
              </button>
            ))}
            <button
              disabled={!marks.length || saving}
              onClick={() => setMarks((m) => m.slice(0, -1))}
            >
              Undo
            </button>
            <button
              disabled={!marks.length || saving}
              onClick={() => setMarks([])}
            >
              Clear marks
            </button>
          </div>
          {tool === "text" && (
            <label>
              Label text
              <input
                aria-label="Markup label"
                value={label}
                maxLength={120}
                disabled={saving}
                onChange={(e) => setLabel(e.target.value)}
              />
              <small>Click the image to place this label.</small>
            </label>
          )}
          <div className="markup-canvas-frame">
            <canvas
              ref={canvas}
              aria-label="Draw on captured model"
              tabIndex={0}
              onPointerDown={(e) => {
                if (
                  e.button !== 0 ||
                  !ready ||
                  saving ||
                  marks.length >= 150 ||
                  pointCount >= 20000
                )
                  return;
                e.currentTarget.setPointerCapture(e.pointerId);
                const p = point(e);
                if (tool === "text") {
                  if (label.trim())
                    setMarks((m) => [
                      ...m,
                      { kind: tool, points: [p], text: label.trim() },
                    ]);
                  return;
                }
                current.current = { kind: tool, points: [p, p] };
                setDraft(current.current);
              }}
              onPointerMove={(e) => {
                const mark = current.current;
                if (!mark || saving || pointCount + mark.points.length >= 20000)
                  return;
                const p = point(e);
                current.current = {
                  ...mark,
                  points:
                    mark.kind === "pen"
                      ? [...mark.points, p]
                      : [mark.points[0]!, p],
                };
                setDraft(current.current);
              }}
              onPointerUp={finish}
              onPointerCancel={() => {
                current.current = undefined;
                setDraft(undefined);
              }}
            />
          </div>
          <label>
            Instruction for this view
            <textarea
              aria-label="Markup instruction"
              value={note}
              maxLength={2000}
              disabled={saving}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: add a 6 mm through hole here, 10 mm from the edge."
            />
          </label>
          {(marks.length >= 150 || pointCount >= 20000) && (
            <p role="status">
              Markup limit reached. Undo or clear marks to continue.
            </p>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="markup-actions">
            <button disabled={saving} onClick={close}>
              Cancel
            </button>
            <button
              className="accent"
              disabled={!ready || saving || !!draft}
              onClick={async () => {
                if (!canvas.current || savingRef.current) return;
                savingRef.current = true;
                setSaving(true);
                setError("");
                try {
                  const asset = await save({
                    ...capture,
                    pngDataUrl: canvas.current.toDataURL("image/png"),
                    note,
                  });
                  if (!mounted.current) return;
                  attached(asset);
                  close();
                } catch (e) {
                  if (mounted.current)
                    setError(e instanceof Error ? e.message : String(e));
                } finally {
                  savingRef.current = false;
                  if (mounted.current) setSaving(false);
                }
              }}
            >
              {saving ? "Attaching view…" : "Attach to prompt"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
