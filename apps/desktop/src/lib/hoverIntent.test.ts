import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_HOVER_INTENT_MS, createHoverIntent } from "./hoverIntent";

describe("createHoverIntent", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("triggers after the configured delay", () => {
    const onTrigger = vi.fn<(key: string) => void>();
    const intent = createHoverIntent(180, onTrigger);

    intent.enter("the-powder-toy");
    vi.advanceTimersByTime(179);
    expect(onTrigger).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onTrigger).toHaveBeenCalledWith("the-powder-toy");
  });

  it("cancels prior pending timers on rapid moves so only the final key fires", () => {
    const onTrigger = vi.fn<(key: string) => void>();
    const intent = createHoverIntent(160, onTrigger);

    intent.enter("supertux");
    vi.advanceTimersByTime(90);
    intent.enter("openra");
    vi.advanceTimersByTime(90);
    intent.enter("the-powder-toy");

    vi.advanceTimersByTime(159);
    expect(onTrigger).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onTrigger).toHaveBeenCalledWith("the-powder-toy");
  });

  it("cancels the pending trigger on leave", () => {
    const onTrigger = vi.fn<(key: string) => void>();
    const intent = createHoverIntent(160, onTrigger);

    intent.enter("unciv");
    vi.advanceTimersByTime(100);
    intent.leave();

    vi.advanceTimersByTime(500);
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it("fires immediately and cancels any pending delayed trigger", () => {
    const onTrigger = vi.fn<(key: string) => void>();
    const intent = createHoverIntent(160, onTrigger);

    intent.enter("supertuxkart");
    vi.advanceTimersByTime(50);
    intent.immediate("conchetufight");

    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onTrigger).toHaveBeenCalledWith("conchetufight");

    vi.advanceTimersByTime(500);
    expect(onTrigger).toHaveBeenCalledTimes(1);
  });

  it("cancels pending triggers and prevents future triggers after dispose", () => {
    const onTrigger = vi.fn<(key: string) => void>();
    const intent = createHoverIntent(160, onTrigger);

    intent.enter("brogue-ce");
    intent.dispose();
    intent.enter("openra");
    intent.immediate("luanti");

    vi.advanceTimersByTime(500);
    expect(onTrigger).not.toHaveBeenCalled();
  });

  it("uses the default 160ms delay when delayMs is omitted via undefined", () => {
    const onTrigger = vi.fn<(key: number) => void>();
    const intent = createHoverIntent<number>(undefined, onTrigger);

    expect(DEFAULT_HOVER_INTENT_MS).toBe(160);

    intent.enter(42);
    vi.advanceTimersByTime(159);
    expect(onTrigger).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(onTrigger).toHaveBeenCalledTimes(1);
    expect(onTrigger).toHaveBeenCalledWith(42);
  });
});
