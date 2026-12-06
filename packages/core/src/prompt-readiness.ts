import type { ProviderStatus } from "../../shared-types/src";

export function promptBlocker(input: {
  prompt: string;
  busy: boolean;
  archived: boolean;
  cloudAllowed: boolean;
  provider?: ProviderStatus;
  targetMismatch: boolean;
}):
  | { reason: string; action?: "connections" | "consent" | "restore" }
  | undefined {
  if (input.busy)
    return {
      reason:
        "A task is running. Stop it or wait for its native result before sending another request.",
    };
  if (input.archived)
    return {
      reason: "Restore this archived project to continue.",
      action: "restore",
    };
  if (!input.cloudAllowed)
    return {
      reason: "Enable cloud processing for this project to send a request.",
      action: "consent",
    };
  if (!input.provider?.authenticated)
    return {
      reason: input.provider?.detail
        ? `AI unavailable: ${input.provider.detail}`
        : "Check the AI connection and sign in to Codex before sending.",
      action: "connections",
    };
  if (input.targetMismatch)
    return {
      reason:
        "Select SOLIDWORKS for this request; the current target is FreeCAD.",
    };
  if (!input.prompt.trim())
    return { reason: "Type an engineering instruction to send." };
}
