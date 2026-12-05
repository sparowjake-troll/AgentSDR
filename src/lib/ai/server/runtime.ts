import "server-only";

import { getByokSettings } from "../byok";
import { getAiConnection, getAiCredentials } from "../connections";
import { strictProviderRouting, type OpenRouterModelSelection } from "../openrouter-types";
import { createOpenRouterClient } from "./openrouter";

export type StrictOpenRouterRouting = {
  only: string[];
  order: string[];
  allow_fallbacks: false;
  require_parameters: true;
};

export async function getOpenRouterRuntime(
  requested?: OpenRouterModelSelection,
  timeout = 30_000,
) {
  const gateway = gatewayRuntime(requested, timeout);
  if (gateway) return gateway;

  const settings = await getByokSettings();
  if (!settings.byokOnlyConfirmed) {
    throw new Error("OpenRouter BYOK-only routing is not confirmed in AI Settings");
  }
  if (!settings.connectionId) throw new Error("Connect OpenRouter in AI Settings");

  const connection = await getAiConnection(settings.connectionId);
  if (!connection?.verified || connection.providerKey !== "openrouter") {
    throw new Error("The OpenRouter connection in AI Settings is unavailable");
  }
  const credentials = await getAiCredentials(connection.id);
  if (!credentials?.apiKey) throw new Error("Reconnect OpenRouter in AI Settings");

  const selection = requested ?? settings.defaultModel;
  if (!selection) throw new Error("Choose a default OpenRouter model in AI Settings");
  if (!settings.providers.includes(selection.provider)) {
    throw new Error(`OpenRouter provider ${selection.provider} is not enabled in AI Settings`);
  }
  if (!settings.modelsByProvider[selection.provider]?.includes(selection.modelId)) {
    throw new Error(`Model ${selection.modelId} is not enabled for ${selection.provider} in AI Settings`);
  }

  const provider: StrictOpenRouterRouting = strictProviderRouting(selection.provider);
  return {
    client: createOpenRouterClient(credentials.apiKey, timeout),
    apiKey: credentials.apiKey,
    connection,
    selection,
    provider,
  };
}

/**
 * GetMax: with AI_GATEWAY_BASE_URL + AI_GATEWAY_API_KEY set, every org uses the
 * server's own router (OmniRoute) and skips the OpenRouter BYOK setup.
 * AI_GATEWAY_MODEL is the default; a caller's own "vendor/model" id is kept.
 */
function gatewayRuntime(requested: OpenRouterModelSelection | undefined, timeout: number) {
  const apiKey = process.env.AI_GATEWAY_API_KEY?.trim();
  if (!process.env.AI_GATEWAY_BASE_URL?.trim() || !apiKey) return null;
  const fallback = process.env.AI_GATEWAY_MODEL?.trim() || "auto/best-chat";
  const modelId = requested?.modelId?.includes("/") && process.env.AI_GATEWAY_KEEP_MODELS === "1" ? requested.modelId : fallback;
  const selection = { provider: requested?.provider ?? "gateway", modelId } as OpenRouterModelSelection;
  const provider: StrictOpenRouterRouting = strictProviderRouting(selection.provider);
  return {
    client: createOpenRouterClient(apiKey, timeout),
    apiKey,
    connection: { id: "gateway", providerKey: "openrouter", name: "AI gateway", enabled: true, verified: true },
    selection,
    provider,
  };
}
