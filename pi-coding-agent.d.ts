declare module "@earendil-works/pi-coding-agent" {
  export interface ExtensionContext {
    cwd: string;
    hasUI: boolean;
    ui: { notify(message: string, type?: "info" | "warning" | "error"): void };
    mode: "tui" | "rpc" | "json" | "print";
    isIdle(): boolean;
    isProjectTrusted(): boolean;
    signal?: AbortSignal;
    abort(): void;
    hasPendingMessages(): boolean;
    shutdown(): void;
    getContextUsage(): { tokens: number | null; contextWindow: number; percent: number | null } | undefined;
    compact(options?: { onComplete?: (result: unknown) => void; onError?: (error: Error) => void }): void;
    getSystemPrompt(): string;
  }

  export interface ExtensionAPI {
    on(event: string, handler: (event: unknown, ctx: ExtensionContext) => unknown): void;
    sendUserMessage(content: string, options?: { deliverAs?: "steer" | "followUp" }): void;
  }

  export class SettingsManager {
    static create(cwd: string, agentDir?: string, options?: unknown): SettingsManager;
    getGlobalSettings(): unknown;
    getProjectSettings(): unknown;
  }
}
