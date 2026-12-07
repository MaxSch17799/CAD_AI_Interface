import { load } from "cheerio";
import { fetchPublic, publicUrl } from "./reference-network";
import { digest } from "./project-workspace";
export interface DownloadAction {
  kind: "peli-download";
  sourceUrl: string;
  downloadUrl: string;
  terms: string;
  termsSha256: string;
  name: string;
  state: "pending" | "dispatched" | "completed" | "failed";
  referenceId?: string;
  error?: string;
}
export function gatedCadUrl(value: string) {
  const url = publicUrl(value);
  return (
    url.hostname === "business.pelican.com" &&
    url.pathname.startsWith("/storage/docs/cad/")
  );
}
export function capturePeliAgreement(
  html: Buffer,
  sourceUrl: string,
  downloadUrl: string,
  name?: string,
): DownloadAction {
  const source = publicUrl(sourceUrl),
    target = publicUrl(downloadUrl);
  if (
    source.protocol !== "https:" ||
    source.hostname !== "business.pelican.com" ||
    !/^\/(us|ca|au)\/en\/resources\/downloads\/?$/.test(source.pathname) ||
    source.search ||
    !gatedCadUrl(target.href) ||
    target.protocol !== "https:"
  )
    throw new Error(
      "This agreement adapter supports the current Pelican CAD-download page and its listed HTTPS files only.",
    );
  const $ = load(html.toString("utf8"));
  if (
    !$("#cad-terms-checkbox").is('input[type="checkbox"]') ||
    !$("#cad-confirm-button").length ||
    !$("#cad-downloads-content").length ||
    $("#cad-terms-section form").length
  )
    throw new Error(
      "The manufacturer's agreement workflow changed. It needs review before automated downloads.",
    );
  const terms = $("#cad-terms-section")
    .text()
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
  if (
    terms.length < 300 ||
    terms.length > 10000 ||
    !terms.includes("Confidential Information") ||
    !terms.includes("bound to this agreement")
  )
    throw new Error("The full manufacturer terms could not be captured.");
  const listed = $("#cad-downloads-content a[href]")
    .toArray()
    .some((a) => {
      try {
        return (
          publicUrl(new URL($(a).attr("href")!, source).href).href ===
          target.href
        );
      } catch {
        return false;
      }
    });
  if (!listed)
    throw new Error("The requested file is not listed by this agreement page.");
  return {
    kind: "peli-download",
    sourceUrl: source.href,
    downloadUrl: target.href,
    terms,
    termsSha256: digest(terms),
    name:
      name?.trim().slice(0, 160) ||
      decodeURIComponent(target.pathname.split("/").pop() || "CAD download"),
    state: "pending",
  };
}
export async function inspectDownloadAgreement(
  sourceUrl: string,
  downloadUrl: string,
  name?: string,
  signal?: AbortSignal,
) {
  // Validate source before requesting; capture repeats validation of the resolved URL.
  const source = publicUrl(sourceUrl);
  if (source.hostname !== "business.pelican.com")
    throw new Error("No agreement adapter is available for this source.");
  const page = await fetchPublic(source.href, signal, 3 * 1024 * 1024);
  return capturePeliAgreement(page.bytes, page.finalUrl, downloadUrl, name);
}
