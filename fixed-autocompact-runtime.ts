import { isThresholdReached } from "./fixed-autocompact-config.ts";

export interface RuntimeCompactionOptions {
  onComplete?: () => void;
  onError?: (error: Error) => void;
}

export interface RuntimeContext {
  hasUI: boolean;
  isIdle(): boolean;
  getContextUsage(): { tokens: number } | undefined;
  abort(): void;
  compact(options: RuntimeCompactionOptions): void;
  ui: {
    notify(message: string, level: "info" | "warning" | "error"): void;
  };
}

export interface FixedAutocompactRuntime {
  check(ctx: RuntimeContext): void;
  reset(): void;
}

export function createRuntime(threshold: number): FixedAutocompactRuntime {
  let compactionInFlight = false;

  function notify(
    ctx: RuntimeContext,
    message: string,
    level: "info" | "warning" | "error",
  ): void {
    if (ctx.hasUI) {
      ctx.ui.notify(message, level);
    }
  }

  function finish(ctx: RuntimeContext): void {
    compactionInFlight = false;
    notify(ctx, "Compaction completed", "info");
  }

  function fail(ctx: RuntimeContext, error: Error): void {
    compactionInFlight = false;
    notify(ctx, `Compaction failed: ${error.message}`, "error");
  }

  return {
    check(ctx): void {
      const totalTokens = ctx.getContextUsage()?.tokens;
      if (!isThresholdReached(totalTokens, threshold) || compactionInFlight) {
        return;
      }

      compactionInFlight = true;
      notify(ctx, "Compaction started", "info");

      if (!ctx.isIdle()) {
        ctx.abort();
      }

      try {
        ctx.compact({
          onComplete: () => finish(ctx),
          onError: (error) => fail(ctx, error),
        });
      } catch (error) {
        fail(ctx, error instanceof Error ? error : new Error(String(error)));
      }
    },

    reset(): void {
      compactionInFlight = false;
    },
  };
}
