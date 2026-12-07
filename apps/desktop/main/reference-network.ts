import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP } from "node:net";

const blocked = new BlockList();
for (const [ip, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(ip, bits);
const global6 = new BlockList();
global6.addSubnet("2000::", 3, "ipv6");
for (const [ip, bits] of [
  ["2001::", 32],
  ["2001:db8::", 32],
  ["2002::", 16],
] as const)
  blocked.addSubnet(ip, bits, "ipv6");
export function publicAddress(ip: string) {
  return isIP(ip) === 4
    ? !blocked.check(ip, "ipv4")
    : isIP(ip) === 6 && global6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}
export function publicUrl(value: string) {
  const url = new URL(value);
  if (
    !["https:", "http:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    (url.port && !["80", "443"].includes(url.port))
  )
    throw new Error(
      "Use a public HTTP(S) URL without credentials or a custom port.",
    );
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    (isIP(host) && !publicAddress(host))
  )
    throw new Error("Local and private network references are not supported.");
  url.hash = "";
  return url;
}
export async function fetchPublic(
  value: string,
  signal?: AbortSignal,
  limit = 32 * 1024 * 1024,
  hops = 0,
  allowUrl?: (url: URL) => void,
): Promise<{ bytes: Buffer; finalUrl: string; contentType: string }> {
  if (hops > 5) throw new Error("Too many redirects.");
  signal?.throwIfAborted();
  const url = publicUrl(value),
    host = url.hostname.replace(/^\[|\]$/g, "");
  allowUrl?.(url);
  const addresses = isIP(host)
    ? [{ address: host, family: isIP(host) }]
    : await lookup(host, { all: true });
  if (!addresses.length || addresses.some((a) => !publicAddress(a.address)))
    throw new Error("Reference resolved to a non-public network address.");
  const pinned = addresses[0]!;
  return new Promise((resolve, reject) => {
    const req = (url.protocol === "https:" ? httpsRequest : httpRequest)(
      url,
      {
        method: "GET",
        signal,
        agent: false,
        family: pinned.family,
        lookup: ((
          _host: string,
          options: { all?: boolean },
          callback: Function,
        ) =>
          options.all
            ? callback(null, [pinned])
            : callback(null, pinned.address, pinned.family)) as any,
        headers: {
          "User-Agent": "CADCopilot/0.7 public-reference-reader",
          Accept:
            "text/html,application/pdf,image/png,image/jpeg,image/webp,application/step,*/*;q=0.5",
          "Accept-Encoding": "identity",
        },
      },
      (response) => {
        if ([301, 302, 303, 307, 308].includes(response.statusCode ?? 0)) {
          const location = response.headers.location;
          response.destroy();
          if (!location)
            return reject(new Error("Redirect has no destination."));
          let destination: URL;
          try {
            destination = publicUrl(new URL(location, url).href);
          } catch (error) {
            reject(error);
            return;
          }
          if (url.protocol === "https:" && destination.protocol !== "https:")
            return reject(new Error("Insecure reference redirect."));
          fetchPublic(destination.href, signal, limit, hops + 1, allowUrl).then(
            resolve,
            reject,
          );
          return;
        }
        if (response.statusCode !== 200) {
          response.destroy();
          return reject(
            new Error(
              `Source returned HTTP ${response.statusCode}. Try another public source; login and anti-bot pages cannot be bypassed.`,
            ),
          );
        }
        if (Number(response.headers["content-length"] ?? 0) > limit) {
          response.destroy();
          return reject(
            new Error("Reference exceeds the download size limit."),
          );
        }
        let size = 0;
        const chunks: Buffer[] = [];
        response.on("data", (chunk) => {
          size += chunk.length;
          if (size > limit) {
            response.destroy(
              new Error("Reference exceeds the download size limit."),
            );
            return;
          }
          chunks.push(chunk);
        });
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            bytes: Buffer.concat(chunks),
            finalUrl: url.href,
            contentType: String(response.headers["content-type"] ?? ""),
          }),
        );
      },
    );
    const timer = setTimeout(
      () =>
        req.destroy(
          new Error("Reference download timed out after 45 seconds."),
        ),
      45000,
    );
    req.once("close", () => clearTimeout(timer));
    req.once("error", reject);
    req.end();
  });
}
