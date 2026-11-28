import { config } from "../config.js";
import { ProviderError } from "./openaiCompatible.js";
import { groqProvider } from "./groqProvider.js";
import { openaiProvider } from "./openaiProvider.js";
import { testProvider } from "./testProvider.js";
import { createFallbackProvider } from "./fallbackProvider.js";

/**
 * Provider selection.
 *
 * MASTERY runs on a live language model. The only stubs are:
 *   - `test`, available outside production for the automated test suite;
 *   - `unconfigured`, which always throws, so a missing key is visible
 *     instead of silently returning deterministic data.
 */
const requested = config.aiProvider;
const requestedFallback = config.aiFallbackProvider;

const isProduction = config.nodeEnv === "production";

const unconfiguredProvider = {
  id: "unconfigured",
  label: "No AI provider configured",
  async generateJSON() {
    throw new ProviderError(
      "No AI provider is configured. Set GROQ_API_KEY and AI_PROVIDER=groq in .env, then restart the server.",
    );
  },
};

const fallbackStatus = () => {
  if (!requestedFallback) return null;
  if (requestedFallback === "openai") {
    const configured = Boolean(config.openai.apiKey);
    return {
      provider: "openai",
      configured,
      label: `OpenAI-compatible · ${config.openai.model}`,
      note: configured
        ? "If the primary provider fails, requests automatically fall back to this OpenAI-compatible endpoint."
        : "AI_FALLBACK_PROVIDER=openai but OPENAI_API_KEY is missing; fallback is disabled until the key is set.",
    };
  }
  return {
    provider: requestedFallback,
    configured: false,
    label: requestedFallback,
    note: `AI_FALLBACK_PROVIDER=${requestedFallback} is not supported. Use openai.`,
  };
};

const withFallback = (primary) => {
  const fallback = fallbackStatus();
  if (primary.id === "test" || primary.id === "unconfigured") return primary;
  if (fallback?.provider === "openai" && fallback.configured) {
    return createFallbackProvider({ primary, fallback: openaiProvider });
  }
  return primary;
};

export const providerStatus = () => {
  const fallback = fallbackStatus();

  if (requested === "groq") {
    const configured = Boolean(config.groq.apiKey);
    const models = config.groq.models || [config.groq.model];
    const baseLabel = models.length > 1 ? `Groq · ${models.join(" → ")}` : `Groq · ${config.groq.model}`;
    const fallbackActive = Boolean(fallback?.provider === "openai" && fallback.configured);
    return {
      active: "groq",
      requested,
      label: fallbackActive ? `${baseLabel} → ${fallback.label}` : baseLabel,
      aiConfigured: configured,
      fallback: fallback || undefined,
      note: configured
        ? fallbackActive
          ? "Every agent calls Groq live, falls back through the configured Groq model chain, then falls back to the configured OpenAI-compatible provider if Groq is exhausted. There is no deterministic fallback."
          : models.length > 1
            ? "Every agent calls Groq live and falls back through the configured model chain if one is rate-limited. There is no deterministic fallback."
            : "Every agent calls Groq live. There is no deterministic fallback."
        : "AI_PROVIDER=groq but GROQ_API_KEY is missing. Agent calls will fail until the key is set.",
    };
  }

  if (requested === "openai") {
    const configured = Boolean(config.openai.apiKey);
    return {
      active: "openai",
      requested,
      label: `OpenAI-compatible · ${config.openai.model}`,
      aiConfigured: configured,
      fallback: fallback || undefined,
      note: configured
        ? "Every agent calls the configured chat-completions endpoint live. There is no deterministic fallback."
        : "AI_PROVIDER=openai but OPENAI_API_KEY is missing. Agent calls will fail until the key is set.",
    };
  }

  if (requested === "test" && !isProduction) {
    return {
      active: "test",
      requested,
      label: "Test stub (not a language model)",
      aiConfigured: true,
      note: "AI_PROVIDER=test is a test-only stub. It must never be used in production.",
    };
  }

  return {
    active: "unconfigured",
    requested,
    label: "No AI provider configured",
    aiConfigured: false,
    fallback: fallback || undefined,
    note: `AI_PROVIDER=${requested} is not a supported provider. Use groq, openai, or test outside production.`,
  };
};

export const getAiProvider = () => {
  const { active } = providerStatus();

  if (active === "groq") return withFallback(groqProvider);
  if (active === "openai") return openaiProvider;
  if (active === "test") return testProvider;
  return unconfiguredProvider;
};

export { ProviderError };
