import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";
import { normalizeConfig } from "./fixed-autocompact-config.ts";
import { createRuntime, type RuntimeContext } from "./fixed-autocompact-runtime.ts";

interface SettingsRecord {
  [key: string]: unknown;
}

interface TestContext extends ExtensionContext {
  /** Test-only injection; Pi supplies settings through SettingsManager below. */
  settings?: unknown;
}

function isRecord(value: unknown): value is SettingsRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeSettings(globalSettings: unknown, projectSettings: unknown): unknown {
  if (!isRecord(globalSettings) && !isRecord(projectSettings)) return undefined;
  const merged: SettingsRecord = {
    ...(isRecord(globalSettings) ? globalSettings : {}),
    ...(isRecord(projectSettings) ? projectSettings : {}),
  };
  const globalFixed = isRecord(globalSettings) && isRecord(globalSettings.fixedAutocompact)
    ? globalSettings.fixedAutocompact
    : {};
  const projectFixed = isRecord(projectSettings) && isRecord(projectSettings.fixedAutocompact)
    ? projectSettings.fixedAutocompact
    : {};
  if (Object.keys(globalFixed).length > 0 || Object.keys(projectFixed).length > 0) {
    merged.fixedAutocompact = { ...globalFixed, ...projectFixed };
  }
  return merged;
}

async function resolvedSettings(ctx: ExtensionContext): Promise<unknown> {
  // The public ExtensionContext does not expose arbitrary resolved settings. The
  // supported SettingsManager API owns global/project loading and precedence; the
  // optional property only keeps this adapter smoke-testable without Pi internals.
  const injected = (ctx as TestContext).settings;
  if (injected !== undefined) return injected;

  try {
    const { SettingsManager } = await import("@earendil-works/pi-coding-agent");
    const manager = SettingsManager.create(ctx.cwd);
    return mergeSettings(manager.getGlobalSettings(), manager.getProjectSettings());
  } catch {
    // Loading outside Pi has no supported settings source; remain safely disabled.
    return undefined;
  }
}

function runtimeContext(ctx: ExtensionContext, pi: ExtensionAPI): RuntimeContext {
  return {
    hasUI: ctx.hasUI,
    isIdle: () => ctx.isIdle(),
    getContextUsage: () => {
      const usage = ctx.getContextUsage();
      return usage?.tokens == null ? undefined : { tokens: usage.tokens };
    },
    abort: () => ctx.abort(),
    compact: (options) => ctx.compact({ onComplete: options.onComplete, onError: options.onError }),
    continueAfterCompaction: () => {
      pi.sendUserMessage("Continue the interrupted task.", { deliverAs: "followUp" });
    },
    ui: {
      notify: (message, level) => ctx.ui.notify(message, level),
    },
  };
}

export default function fixedAutocompact(pi: ExtensionAPI): void {
  let runtime: ReturnType<typeof createRuntime> | undefined;
  let registered = false;

  const check = (_event: unknown, ctx: ExtensionContext): void => {
    runtime?.check(runtimeContext(ctx, pi));
  };

  const registerThresholdHandlers = (): void => {
    if (registered) return;
    registered = true;
    // This hook cannot cancel/retry a provider request through its return value.
    // It remains the final observation point; finalized boundaries below are
    // authoritative and use Pi's native compact/abort lifecycle.
    pi.on("before_provider_request", check);
    pi.on("turn_end", check);
    pi.on("tool_result", check);
  };

  pi.on("session_start", async (_event, ctx) => {
    runtime?.reset();
    runtime = undefined;

    const config = normalizeConfig(await resolvedSettings(ctx));
    if (!config.enabled) return;
    runtime = createRuntime(config.contextTokens);
    registerThresholdHandlers();
  });

  pi.on("session_shutdown", () => {
    runtime?.reset();
    runtime = undefined;
  });
}
