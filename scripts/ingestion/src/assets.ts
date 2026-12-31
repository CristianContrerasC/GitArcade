import type {
  AssetArch,
  AssetFormat,
  AssetOs,
  ReleaseAsset,
} from "@gitarcade/contracts";

const REJECT_ASSET_RE =
  /(linux|ubuntu|debian|fedora|appimage|flatpak|snap|macos|darwin|osx|\.dmg$|\.pkg$|android|\.apk$|\.aab$|\bios\b|\.ipa$|switch|ps4|ps5|xbox|wasm|html5|web|browser|\.deb$|\.rpm$|\.tar\.(gz|xz|bz2|zst)$|\.tgz$|source|src|\.pdb$|\.dbg$|debug|symbols|checksum|sha256|sha512|\.sig$|\.asc$|\.txt$|\.md$|\.jar$)/i;

const WINDOWS_HINT_RE = /(win(dows|32|64)?|w64|w32|mingw|msvc|\.exe$|\.msi$)/i;

export function inferAssetOs(name: string): AssetOs {
  if (/(linux|ubuntu|appimage|flatpak|\.deb$|\.rpm$|\.tar\.)/i.test(name)) return "linux";
  if (/(macos|darwin|osx|\.dmg$|\.pkg$)/i.test(name)) return "macos";
  if (WINDOWS_HINT_RE.test(name)) return "windows";
  return "other";
}

export function inferAssetArch(name: string): AssetArch {
  if (/(arm64|aarch64)/i.test(name)) return "arm64";
  if (/(x86_64|x64|win64|windows64|amd64|64bit)/i.test(name)) return "x64";
  if (/(win32|x86|i686|i386|32bit)/i.test(name)) return "x86";
  return "unknown";
}

export function inferAssetFormat(name: string): AssetFormat {
  const lower = name.toLowerCase();
  if (lower.endsWith(".zip")) return "zip";
  if (lower.endsWith(".exe")) return "exe";
  if (lower.endsWith(".msi")) return "msi";
  return "other";
}

export function parseGitHubDigest(digest?: string | null): string | undefined {
  if (!digest || typeof digest !== "string") return undefined;
  const m = /^sha256:([a-fA-F0-9]{64})$/.exec(digest.trim());
  return m ? m[1].toLowerCase() : undefined;
}

export interface GitHubReleaseAssetRaw {
  name: string;
  browser_download_url: string;
  size: number;
  download_count?: number;
  digest?: string | null;
}

export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}

export function selectWindowsAssets(
  rawAssets: GitHubReleaseAssetRaw[],
  options: { preferredPattern?: string; entrypoint?: string } = {},
): ReleaseAsset[] {
  const candidates: ReleaseAsset[] = [];

  for (const raw of rawAssets) {
    if (!raw?.name || !isHttpsUrl(raw.browser_download_url)) continue;
    if (REJECT_ASSET_RE.test(raw.name)) continue;

    const format = inferAssetFormat(raw.name);
    if (format === "other") continue;

    const os = inferAssetOs(raw.name);
    if (os !== "windows") continue;

    const asset: ReleaseAsset = {
      name: raw.name,
      url: raw.browser_download_url,
      size: Math.max(0, Math.floor(raw.size ?? 0)),
      os,
      architecture: inferAssetArch(raw.name),
      format,
      downloadCount: Math.max(0, Math.floor(raw.download_count ?? 0)),
    };

    const sha256 = parseGitHubDigest(raw.digest);
    if (sha256) asset.sha256 = sha256;
    if (options.entrypoint && format === "zip") asset.entrypoint = options.entrypoint;
    candidates.push(asset);
  }

  let preferredRe: RegExp | undefined;
  if (options.preferredPattern) {
    try {
      preferredRe = new RegExp(options.preferredPattern, "i");
    } catch {
      preferredRe = undefined;
    }
  }

  // Prefer: preferredPattern > portable zip > x64 > exe > msi > native sha256
  candidates.sort((a, b) => {
    const score = (x: ReleaseAsset): number => {
      let s = 0;
      if (preferredRe && preferredRe.test(x.name)) s += 100;
      if (x.architecture === "x64") s += 30;
      else if (x.architecture === "x86") s += 15;
      if (x.format === "zip") s += 20;
      else if (x.format === "exe") s += 10;
      if (x.sha256) s += 12;
      if (/portable/i.test(x.name)) s += 8;
      return s;
    };
    return score(b) - score(a);
  });

  return candidates;
}
