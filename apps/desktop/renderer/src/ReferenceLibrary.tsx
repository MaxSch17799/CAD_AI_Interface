import React, { useEffect, useRef, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import type {
  DesktopApi,
  ProjectReference,
  ToolResult,
} from "../../../../packages/shared-types/src";

export function ReferenceLibrary({
  api,
  projectId,
  busy,
  archived,
}: {
  api: DesktopApi;
  projectId: string;
  busy: boolean;
  archived: boolean;
}) {
  const [assets, setAssets] = useState<ProjectReference[]>([]),
    [selected, setSelected] = useState(""),
    [page, setPage] = useState(1),
    [preview, setPreview] = useState<ToolResult>(),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(false);
  const generation = useRef(0);
  const [zoom, setZoom] = useState(100);
  async function refresh() {
    try {
      setAssets(await api.listReferences(projectId));
    } catch (e) {
      setError(String(e));
    }
  }
  useEffect(() => {
    setAssets([]);
    setSelected("");
    setPage(1);
    setPreview(undefined);
    setError("");
    void refresh();
    return () => {
      generation.current++;
    };
  }, [projectId]);
  useEffect(() => {
    if (!busy) void refresh();
  }, [busy, projectId]);
  useEffect(() => {
    const request = ++generation.current;
    setPreview(undefined);
    setLoading(false);
    if (!selected) return;
    const asset = assets.find((a) => a.id === selected);
    if (asset?.kind === "step" || asset?.kind === "zip") return;
    setLoading(true);
    void api
      .previewReference(projectId, selected, page)
      .then((result) => {
        if (generation.current === request) setPreview(result);
      })
      .catch((e) => {
        if (generation.current === request) setError(String(e));
      })
      .finally(() => {
        if (generation.current === request) setLoading(false);
      });
    return () => {
      generation.current++;
    };
  }, [selected, page, projectId]);
  const asset = assets.find((a) => a.id === selected);
  const data = preview?.data as { pages?: number; text?: string } | undefined;
  return (
    <div className="reference-library inspector-content">
      <h3>Project references</h3>
      <p className="muted small">
        Ask the agent to research a product and gather its images, drawings or
        STEP. References stay with this project. Inspected images and drawing
        pages may be sent to your selected AI when cloud processing is enabled.
      </p>
      <div className="reference-actions">
        <button
          disabled={busy || archived}
          onClick={async () => {
            setError("");
            try {
              const added = await api.attachReferences(projectId);
              await refresh();
              if (added[0]) {
                setSelected(added[0].id);
                setPage(1);
              }
            } catch (e) {
              setError(String(e));
            }
          }}
        >
          Attach files…
        </button>
        <button onClick={refresh}>Refresh</button>
      </div>
      {error && (
        <p role="alert" className="small">
          {error}
        </p>
      )}
      {!assets.length && (
        <p className="muted small">
          No references yet. Public downloads appear here automatically.
        </p>
      )}
      <div className="reference-list">
        {assets.map((item) => (
          <button
            key={item.id}
            className={selected === item.id ? "active" : ""}
            onClick={() => {
              setSelected(item.id);
              setPage(1);
              setError("");
            }}
          >
            <strong>{item.name}</strong>
            <small>
              {item.kind.toUpperCase()} · {(item.bytes / 1024).toFixed(0)} KB ·{" "}
              {item.sourceUrl
                ? new URL(item.sourceUrl).hostname
                : "Local attachment"}
            </small>
          </button>
        ))}
      </div>
      {asset && (
        <div className="reference-preview">
          <h4>{asset.name}</h4>
          {asset.sourceUrl && (
            <button
              onClick={() =>
                void api
                  .openReferenceSource(projectId, asset.id)
                  .catch((e) => setError(String(e)))
              }
            >
              Open source ↗
            </button>
          )}
          {asset.kind === "zip" ? (
            <div>
              <p className="small">
                ZIP package. Extraction retains the source and indexes supported
                drawings, images and STEP files.
              </p>
              {["inspect_archive", "extract_archive"].map((name) => (
                <button
                  key={name}
                  disabled={busy || archived || loading}
                  onClick={async () => {
                    setLoading(true);
                    setError("");
                    try {
                      const r = await api.workbench(name, {
                        assetId: asset.id,
                      });
                      setPreview(r);
                      await refresh();
                    } catch (e) {
                      setError(String(e));
                    } finally {
                      setLoading(false);
                    }
                  }}
                >
                  {name === "inspect_archive" ? "Inspect ZIP" : "Extract ZIP"}
                </button>
              ))}
              {loading && <p role="status">Processing ZIP…</p>}
              {preview && <pre>{JSON.stringify(preview, null, 2)}</pre>}
            </div>
          ) : asset.kind === "step" ? (
            <p className="small">
              Ready for native import. Choose SOLIDWORKS → Create a new part,
              then ask “Import this project’s STEP reference.” Review the import
              card. The imported solid supports native additions; original
              feature history is not recovered.
            </p>
          ) : (
            <>
              {asset.kind === "pdf" && (
                <label className="reference-page">
                  Page{" "}
                  <input
                    type="number"
                    aria-label="Reference PDF page"
                    min={1}
                    max={data?.pages ?? 500}
                    value={page}
                    onChange={(e) => {
                      const n = Number(e.target.value);
                      if (Number.isInteger(n) && n >= 1 && n <= 500) setPage(n);
                    }}
                  />{" "}
                  {data?.pages && `of ${data.pages}`}
                </label>
              )}
              {loading && <p role="status">Rendering reference…</p>}
              {preview && !preview.ok && (
                <p role="alert" className="small">
                  {preview.error?.message}
                </p>
              )}
              {preview?.images?.[0] && (
                <Dialog.Root onOpenChange={() => setZoom(100)}>
                  <Dialog.Trigger asChild>
                    <button
                      className="reference-expand"
                      aria-label="Expand reference"
                    >
                      <img
                        src={preview.images[0].imageUrl}
                        alt={`${asset.name}, page ${page}`}
                      />
                      <small>Expand reference ↗</small>
                    </button>
                  </Dialog.Trigger>
                  <Dialog.Portal>
                    <Dialog.Overlay className="dialog-overlay" />
                    <Dialog.Content className="reference-dialog">
                      <Dialog.Title>
                        {asset.name} · page {page}
                      </Dialog.Title>
                      <Dialog.Description>
                        Inspect the source at a larger scale. Printed dimensions
                        take priority over pixel measurements.
                      </Dialog.Description>
                      <div className="reference-actions">
                        <label>
                          Zoom{" "}
                          <input
                            aria-label="Reference zoom"
                            type="range"
                            min={50}
                            max={250}
                            step={25}
                            value={zoom}
                            onChange={(e) => setZoom(Number(e.target.value))}
                          />
                          {zoom}%
                        </label>
                        <Dialog.Close asChild>
                          <button>Close reference</button>
                        </Dialog.Close>
                      </div>
                      <div className="reference-large-image">
                        <img
                          style={{ width: `${zoom}%` }}
                          src={preview.images[0].imageUrl}
                          alt={`${asset.name}, page ${page}`}
                        />
                      </div>
                    </Dialog.Content>
                  </Dialog.Portal>
                </Dialog.Root>
              )}
              {data?.text && (
                <details>
                  <summary>Drawing text</summary>
                  <p className="small reference-text">{data.text}</p>
                </details>
              )}
            </>
          )}
          <p className="muted small">
            Printed dimensions take priority. Lengths inferred from a calibrated
            image are estimates. Photos alone cannot establish hidden geometry
            or exact dimensions.
          </p>
        </div>
      )}
    </div>
  );
}
