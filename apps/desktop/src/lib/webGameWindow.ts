const MAX_SLUG_LEN = 48;

export function sanitizeWebGameLabel(slug: string): string {
  const cleaned = slug
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, MAX_SLUG_LEN)
    .replace(/^[-_]+|[-_]+$/g, "");

  if (!cleaned) {
    throw new Error("Identificador de juego no válido para abrir ventana.");
  }
  return `webgame-${cleaned}`;
}

function isForbiddenIpv4(hostname: string): boolean {
  const match = hostname.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!match) return false;
  const octets = match.slice(1).map((part) => Number(part));
  if (octets.some((o) => !Number.isInteger(o) || o < 0 || o > 255)) return true;

  const [a, b, c] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a === 192 && b === 0 && c === 2) return true;
  if (a === 198 && b === 51 && c === 100) return true;
  if (a === 203 && b === 0 && c === 113) return true;
  if (a >= 224) return true;
  return false;
}

function isForbiddenIpv6(hostname: string): boolean {
  if (!hostname.startsWith("[") || !hostname.endsWith("]")) return false;
  const addr = hostname.slice(1, -1).toLowerCase();
  if (addr === "::1" || addr === "::" || addr === "0:0:0:0:0:0:0:1") return true;
  if (addr.startsWith("fc") || addr.startsWith("fd")) return true;
  if (addr.startsWith("fe80:") || addr.startsWith("ff")) return true;
  if (addr.startsWith("2001:db8:") || addr.startsWith("2001:0db8:")) return true;
  const mappedIdx = addr.lastIndexOf("::");
  if (addr.startsWith("::ffff:") && mappedIdx !== -1) {
    const tail = addr.slice("::ffff:".length);
    if (isForbiddenIpv4(tail)) return true;
  }
  return false;
}

export function validateWebGameUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error("El enlace del juego no es válido.");
  }

  if (parsed.protocol !== "https:") {
    throw new Error("Solo se permiten juegos web seguros (HTTPS).");
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    isForbiddenIpv4(host) ||
    isForbiddenIpv6(host)
  ) {
    throw new Error("La dirección del juego no está permitida por seguridad.");
  }

  return parsed.toString();
}

export function openWebGamePopup(
  slug: string,
  url: string,
  opener: typeof window.open = window.open.bind(window),
): void {
  const label = sanitizeWebGameLabel(slug);
  const safeUrl = validateWebGameUrl(url);
  const opened = opener(safeUrl, label, "popup=yes,width=1280,height=760,noopener,noreferrer");
  if (!opened) {
    opener(safeUrl, "_blank", "noopener,noreferrer");
  }
}
