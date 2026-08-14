import { isThresholdReached } from "./fixed-autocompact-config.ts";

const WARNING_THRESHOLDS = [25_000, 10_000, 5_000] as const;

function formatTokenCount(tokens: number): string {
  return `${Math.round(tokens / 1_000)}k`;
}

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
  continueAfterCompaction?: () => void;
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
  let lowestWarningEmitted: number | undefined;

  function notify(
    ctx: RuntimeContext,
    message: string,
    level: "info" | "warning" | "error",
  ): void {
    if (ctx.hasUI) {
      ctx.ui.notify(message, level);
    }
  }

  function finish(ctx: RuntimeContext, shouldContinue: boolean): void {
    compactionInFlight = false;
    lowestWarningEmitted = undefined;
    notify(ctx, "Compaction completed", "info");
    if (shouldContinue) {
      ctx.continueAfterCompaction?.();
    }
  }

  function fail(ctx: RuntimeContext, error: Error): void {
    compactionInFlight = false;
    lowestWarningEmitted = undefined;
    notify(ctx, `Compaction failed: ${error.message}`, "error");
  }

  function warnIfNeeded(
    ctx: RuntimeContext,
    totalTokens: number | undefined,
  ): void {
    if (
      !ctx.hasUI ||
      totalTokens === undefined ||
      !Number.isFinite(totalTokens) ||
      totalTokens >= threshold
    ) {
      return;
    }

    const remainingTokens = threshold - totalTokens;
    const reachedThreshold = WARNING_THRESHOLDS.reduce<number | undefined>(
      (reached, warningThreshold) =>
        remainingTokens <= warningThreshold ? warningThreshold : reached,
      undefined,
    );

    if (
      reachedThreshold === undefined ||
      (lowestWarningEmitted !== undefined && reachedThreshold >= lowestWarningEmitted)
    ) {
      return;
    }

    lowestWarningEmitted = reachedThreshold;
    notify(
      ctx,
      `~${formatTokenCount(reachedThreshold)} tokens to compact`,
      "warning",
    );
  }

  return {
    check(ctx): void {
      const totalTokens = ctx.getContextUsage()?.tokens;
      warnIfNeeded(ctx, totalTokens);
      if (!isThresholdReached(totalTokens, threshold) || compactionInFlight) {
        return;
      }

      compactionInFlight = true;
      notify(ctx, "Compaction started", "info");
      const shouldContinue = !ctx.isIdle();

      if (shouldContinue) {
        ctx.abort();
      }

      try {
        ctx.compact({
          onComplete: () => finish(ctx, shouldContinue),
          onError: (error) => fail(ctx, error),
        });
      } catch (error) {
        fail(ctx, error instanceof Error ? error : new Error(String(error)));
      }
    },

    reset(): void {
      compactionInFlight = false;
      lowestWarningEmitted = undefined;
    },
  };
}
