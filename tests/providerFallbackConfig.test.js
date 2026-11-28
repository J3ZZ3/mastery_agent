import test from "node:test";
import assert from "node:assert/strict";

process.env.AI_PROVIDER = "groq";
process.env.AI_FALLBACK_PROVIDER = "openai";
process.env.GROQ_API_KEY = "groq-test-key";
process.env.GROQ_MODEL = "primary-model";
process.env.GROQ_MODEL_FALLBACKS = "";
process.env.OPENAI_API_KEY = ""; // missing on purpose
process.env.OPENAI_MODEL = "fallback-model";

const { providerStatus, getAiProvider } = await import("../server/providers/index.js");

test("reports a misconfigured fallback without breaking the primary provider", async () => {
  const status = providerStatus();
  assert.equal(status.active, "groq");
  assert.equal(status.fallback?.provider, "openai");
  assert.equal(status.fallback?.configured, false);
  assert.match(status.fallback?.note || "", /OPENAI_API_KEY is missing/);
  assert.doesNotMatch(status.label, /OpenAI-compatible · fallback-model/);

  // The selected provider should still be the Groq provider (no wrapper).
  const provider = getAiProvider();
  assert.equal(provider.id, "groq");
});