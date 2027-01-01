export interface HoverIntentController<T = string> {
  enter(key: T): void;
  leave(): void;
  immediate(key: T): void;
  dispose(): void;
}

export const DEFAULT_HOVER_INTENT_MS = 160;

export function createHoverIntent<T = string>(
  delayMs: number = DEFAULT_HOVER_INTENT_MS,
  onTrigger: (key: T) => void,
): HoverIntentController<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let disposed = false;

  const cancelPending = () => {
    if (timer !== null) {
      globalThis.clearTimeout(timer);
      timer = null;
    }
  };

  return {
    enter(key: T) {
      if (disposed) return;
      cancelPending();
      const safeDelay = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
      timer = globalThis.setTimeout(() => {
        timer = null;
        if (!disposed) {
          onTrigger(key);
        }
      }, safeDelay);
    },
    leave() {
      cancelPending();
    },
    immediate(key: T) {
      if (disposed) return;
      cancelPending();
      onTrigger(key);
    },
    dispose() {
      disposed = true;
      cancelPending();
    },
  };
}
