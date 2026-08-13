export const DEFAULT_CONTEXT_TOKENS = 100_000;

export interface FixedAutocompactSettings {
  enabled?: unknown;
  contextTokens?: unknown;
}

export interface FixedAutocompactConfig {
  enabled: boolean;
  contextTokens: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function normalizeConfig(settings: unknown): FixedAutocompactConfig {
  const outerSettings = isRecord(settings) ? settings.fixedAutocompact : undefined;
  const fixedAutocompact = isRecord(outerSettings) ? outerSettings : undefined;
  const contextTokens = fixedAutocompact?.contextTokens;
  const normalizedContextTokens =
    typeof contextTokens === "number" &&
    Number.isFinite(contextTokens) &&
    contextTokens > 0
      ? contextTokens
      : DEFAULT_CONTEXT_TOKENS;

  return {
    enabled: fixedAutocompact?.enabled === true,
    contextTokens: normalizedContextTokens,
  };
}

export function isThresholdReached(
  totalTokens: number | null | undefined,
  threshold: number,
): boolean {
  return (
    typeof totalTokens === "number" &&
    Number.isFinite(totalTokens) &&
    totalTokens >= threshold
  );
}
