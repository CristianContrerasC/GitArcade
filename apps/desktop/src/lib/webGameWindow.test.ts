import { describe, expect, it, vi } from "vitest";
import { openWebGamePopup, sanitizeWebGameLabel, validateWebGameUrl } from "./webGameWindow";

describe("webGameWindow helpers", () => {
  it("sanitizes window labels deterministically and safely", () => {
    expect(sanitizeWebGameLabel("conchetufight")).toBe("webgame-conchetufight");
    expect(sanitizeWebGameLabel("  ConchetuFight 3.0!  ")).toBe("webgame-conchetufight30");
    expect(sanitizeWebGameLabel("__demo-game_1__")).toBe("webgame-demo-game_1");
    expect(sanitizeWebGameLabel("x".repeat(80))).toHaveLength("webgame-".length + 48);
  });

  it("rejects empty or invalid slugs", () => {
    expect(() => sanitizeWebGameLabel("")).toThrow();
    expect(() => sanitizeWebGameLabel("   ")).toThrow();
    expect(() => sanitizeWebGameLabel("---___")).toThrow();
    expect(() => sanitizeWebGameLabel("!@#")).toThrow();
  });

  it("accepts public HTTPS web game URLs and rejects insecure or local hosts", () => {
    expect(validateWebGameUrl("https://conchetufight.cl/jugar/")).toBe("https://conchetufight.cl/jugar/");
    expect(() => validateWebGameUrl("http://conchetufight.cl/jugar/")).toThrow(/HTTPS/i);
    expect(() => validateWebGameUrl("not-a-url")).toThrow();
    expect(() => validateWebGameUrl("https://localhost/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://app.local/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://127.0.0.1/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://10.0.0.5/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://192.168.1.20/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://172.16.0.1/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://169.254.169.254/latest")).toThrow();
    expect(() => validateWebGameUrl("https://[::1]/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://[fc00::1]/jugar")).toThrow();
    expect(() => validateWebGameUrl("https://[fe80::1]/jugar")).toThrow();
  });

  it("opens a popup window in non-Tauri mode and falls back to _blank if blocked", () => {
    const fakeWindow = {} as Window;
    const okOpener = vi.fn(() => fakeWindow);
    openWebGamePopup("conchetufight", "https://conchetufight.cl/jugar/", okOpener);
    expect(okOpener).toHaveBeenCalledTimes(1);
    expect(okOpener).toHaveBeenCalledWith(
      "https://conchetufight.cl/jugar/",
      "webgame-conchetufight",
      "popup=yes,width=1280,height=760,noopener,noreferrer",
    );

    const fallbackOpener = vi.fn(() => null);
    openWebGamePopup("conchetufight", "https://conchetufight.cl/jugar/", fallbackOpener);
    expect(fallbackOpener).toHaveBeenCalledTimes(2);
    expect(fallbackOpener).toHaveBeenNthCalledWith(
      2,
      "https://conchetufight.cl/jugar/",
      "_blank",
      "noopener,noreferrer",
    );
  });
});
