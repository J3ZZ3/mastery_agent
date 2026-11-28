import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { z } from "zod";

const groqAttempts = [];
const openaiAttempts = [];

const rateLimit = (res, model) => {
  res.writeHead(429, { "Content-Type": "application/json", "retry-after": "1" });
  res.end(
    JSON.stringify({
      error: {
        message: `Rate limit reached for model ${model}. Please try again in 1s.`,
      },
    }),
  );
};

const groqServer = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const parsed = JSON.parse(body);
  groqAttempts.push({ model: parsed.model, url: req.url });
  rateLimit(res, parsed.model);
});

const openaiServer = createServer(async (req, res) => {
  let body = "";
  for await (const chunk of req) body += chunk;
  const parsed = JSON.parse(body);
  openaiAttempts.push({ model: parsed.model, url: req.url });
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ choices: [{ message: { content: '{"message":"from fallback"}' } }] }));
});

await new Promise((resolve) => groqServer.listen(0, "127.0.0.1", resolve));
await new Promise((resolve) => openaiServer.listen(0, "127.0.0.1", resolve));

process.env.AI_PROVIDER = "groq";
process.env.AI_FALLBACK_PROVIDER = "openai";

process.env.GROQ_BASE_URL = `http://127.0.0.1:${groqServer.address().port}/openai/v1`;
process.env.GROQ_API_KEY = "groq-test-key";
process.env.GROQ_MODEL = "primary-model";
process.env.GROQ_MODEL_FALLBACKS = "";
process.env.GROQ_FALLBACK_RETRIES = "0";
process.env.GROQ_TIMEOUT_MS = "2000";

process.env.OPENAI_BASE_URL = `http://127.0.0.1:${openaiServer.address().port}/v1`;
process.env.OPENAI_API_KEY = "fallback-test-key";
process.env.OPENAI_MODEL = "fallback-model";
process.env.OPENAI_TIMEOUT_MS = "2000";
process.env.OPENAI_MAX_TOKENS = "1200";

const { getAiProvider, providerStatus } = await import("../server/providers/index.js");

test.after(async () => {
  groqServer.closeAllConnections?.();
  openaiServer.closeAllConnections?.();
  await new Promise((resolve) => groqServer.close(resolve));
  await new Promise((resolve) => openaiServer.close(resolve));
});

const call = () =>
  getAiProvider().generateJSON({
    schema: z.object({ message: z.string() }),
    example: { message: "shape example only" },
    instructions: "Return the test message.",
    payload: { input: "test" },
    label: "Test Agent",
  });

test("provider status reports the configured OpenAI-compatible fallback", () => {
  const status = providerStatus();
  assert.equal(status.active, "groq");
  assert.equal(status.fallback?.provider, "openai");
  assert.equal(status.fallback?.configured, true);
  assert.match(status.label, /OpenAI-compatible/);
});

test("falls back to the OpenAI-compatible provider when Groq is exhausted", async () => {
  groqAttempts.length = 0;
  openaiAttempts.length = 0;

  const result = await call();

  assert.equal(result.data.message, "from fallback");
  assert.equal(result.meta.provider, "openai");
  assert.equal(result.meta.fallbackProvider, "openai");
  assert.equal(result.meta.fallbackFromProvider, "groq");
  assert.match(result.meta.primaryError, /Every configured Groq model failed/);
  assert.deepEqual(groqAttempts.map((a) => a.model), ["primary-model"]);
  assert.deepEqual(openaiAttempts.map((a) => a.model), ["fallback-model"]);
});