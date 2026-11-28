import { ProviderError } from "./openaiCompatible.js";

/**
 * Wrap a primary provider with an automatic cross-provider fallback.
 *
 * This is used when Groq is rate-limited or exhausted: instead of failing the
 * learner's step, we retry the same request against a second configured
 * provider (for example Gemini via an OpenAI-compatible endpoint).
 *
 * This is live-model failover, not a deterministic fallback: if both providers
 * fail, the run still throws.
 */
export const createFallbackProvider = ({ primary, fallback }) => ({
  id: primary.id,
  label: `${primary.label} → ${fallback.label}`,
  fallbackProvider: fallback.id,

  async generateJSON(options) {
    try {
      return await primary.generateJSON(options);
    } catch (error) {
      const primaryMessage = error instanceof Error ? error.message : String(error);
      console.warn(
        `[ai] primary provider ${primary.id} failed; trying fallback ${fallback.id}: ${primaryMessage}`,
      );

      try {
        const result = await fallback.generateJSON(options);
        return {
          ...result,
          meta: {
            ...result.meta,
            fallbackProvider: fallback.id,
            fallbackFromProvider: primary.id,
            primaryError: primaryMessage.slice(0, 300),
          },
        };
      } catch (fallbackError) {
        const fallbackMessage =
          fallbackError instanceof Error ? fallbackError.message : String(fallbackError);
        throw new ProviderError(
          `Primary provider failed (${primary.id}): ${primaryMessage} | Fallback provider failed (${fallback.id}): ${fallbackMessage}`,
        );
      }
    }
  },
});