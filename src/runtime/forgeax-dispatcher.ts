import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { inboundAnswer, type AnswerModelResult, type DispatcherOptions } from "./inbound-answer.js";

export const DEFAULT_MODEL = "gpt-6.1-terra";
export const FORGEAX_VERSION = "0.1.18";

function providerUrl(value: string) {
  const url = new URL(value);
  const local = ["127.0.0.1", "localhost", "[::1]"].includes(url.hostname);
  if ((url.protocol !== "https:" && !(local && url.protocol === "http:"))
    || url.username || url.password || url.search || url.hash) {
    throw Error("Set DISPATCHER_OPENAI_BASE_URL to an HTTPS API base URL or an HTTP loopback URL");
  }
  const base = url.href.replace(/\/+$/, "");
  return /\/v\d+$/.test(base) ? base : base + "/v1";
}

async function loadForgeax(env: NodeJS.ProcessEnv) {
  if (!env.DISPATCHER_OPENAI_API_KEY?.trim()) throw Error("Set DISPATCHER_OPENAI_API_KEY for the default ForgeaX backend");
  if (!env.DISPATCHER_OPENAI_BASE_URL?.trim()) throw Error("Set DISPATCHER_OPENAI_BASE_URL to a provider that offers gpt-6.1-terra");
  const baseUrl = providerUrl(env.DISPATCHER_OPENAI_BASE_URL);
  const moduleId = env.DISPATCHER_FORGEAX_MODULE
    ? pathToFileURL(env.DISPATCHER_FORGEAX_MODULE).href
    : "@forgeax/cli";
  const sdk = await import(moduleId).catch(() => {
    throw Error("ForgeaX CLI SDK is unavailable. Install the compatible SDK or set DISPATCHER_FORGEAX_MODULE");
  });
  const required = ["runtimeDescribe", "createCompactionHistory", "createAsyncAgentSession",
    "createOpenAICompatLikeProvider", "buildOpenAIRequestBody"];
  if (!required.every(key => typeof sdk[key] === "function")) throw Error("ForgeaX CLI SDK is incompatible");
  const identity = sdk.runtimeDescribe({ executionMode: "async" });
  if (identity.packageVersion !== FORGEAX_VERSION || identity.executionMode !== "async"
    || identity.transportCapabilities?.openAICompatFetcher !== true) {
    throw Error("ForgeaX CLI SDK must be version 0.1.18 with async execution and OpenAI-compatible fetcher support");
  }

  const endpoint = baseUrl + "/chat/completions";
  const fetcher: typeof fetch = async (input, init) => {
    if (String(input) !== endpoint || init?.method !== "POST") throw Error("Unexpected ForgeaX provider request");
    return fetch(endpoint, { ...init, redirect: "error" });
  };
  const provider = sdk.createOpenAICompatLikeProvider({ apiKey: env.DISPATCHER_OPENAI_API_KEY, baseUrl, fetcher }, {
    api: "openai-compat", defaultBaseUrl: baseUrl, name: "openai-compat", fetcher,
    buildBody: (request: unknown) => sdk.buildOpenAIRequestBody(request, { extraBody: { reasoning_effort: "none" } }),
  });
  return { sdk, identity, provider };
}

/** Run a bounded, tool-free turn. The host owns any work proposed by the reply. */
export async function dispatch(
  input: unknown,
  options: Partial<DispatcherOptions> = {},
  env: NodeJS.ProcessEnv = process.env,
) {
  if (options.run) return inboundAnswer(input, { ...options, run: options.run });

  let backend: ReturnType<typeof loadForgeax> | undefined;
  const run = async (prompt: string, system: string, timeoutMs: number, payload: unknown): Promise<AnswerModelResult> => {
    const { sdk, identity, provider } = await (backend ??= loadForgeax(env));
    const sessionId = randomUUID();
    const session = sdk.createAsyncAgentSession({
      executionMode: "async",
      initialHistory: sdk.createCompactionHistory({ sessionId, epoch: sessionId, revision: 0, messages: [] }),
      context: {
        agentId: sessionId, agentType: "reception", provider, toolContext: {},
        config: { model: DEFAULT_MODEL, maxTurns: 1, tools: [], systemPromptSlots: [], leadingSystemText: () => system },
      },
      retry: { maxRetries: 0 },
      persistHistory: async () => {},
    });
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), timeoutMs);
    let content = "";
    let terminal: string | undefined;
    let turns = 0;
    try {
      for await (const event of session.run({ inputId: sessionId, payload: payload ?? prompt, signal: abort.signal })) {
        if (event.type === "tool_call") {
          abort.abort();
          throw Error("Unexpected tool call in dispatcher");
        }
        if (event.type === "assistant") {
          const value = event.message?.payload?.content;
          content = typeof value === "string" ? value : Array.isArray(value)
            ? value.filter(part => part?.type === "text").map(part => part.text).join("") : "";
        }
        if (event.type === "turn_end") turns++;
        if (event.type === "done") terminal = event.terminal?.reason;
      }
    } finally {
      clearTimeout(timer);
      session.close();
    }
    if (abort.signal.aborted) throw Error("ForgeaX dispatcher turn timed out");
    if (terminal !== "completed") throw Error("ForgeaX dispatcher turn failed. Check provider access to gpt-6.1-terra");
    let value: unknown;
    try {
      value = JSON.parse(content.trim().replace(/^\x60\x60\x60(?:json)?\s*/i, "").replace(/\s*\x60\x60\x60$/, ""));
    } catch {
      throw Error("ForgeaX dispatcher received invalid JSON");
    }
    return {
      value, model: DEFAULT_MODEL, turns, raw: {}, backend: "forgeax",
      runtime: { executionMode: "async", packageVersion: identity.packageVersion, requestedModel: DEFAULT_MODEL, reasoningEffort: "none" },
    };
  };

  return inboundAnswer(input, {
    ...options,
    singleInvocation: options.singleInvocation ?? true,
    run: (prompt, system, timeoutMs) => run(prompt, system, timeoutMs, prompt),
    runImages: options.runImages ?? ((prompt, system, timeoutMs, _effort, images) => run(prompt, system, timeoutMs, [
      { type: "text", text: prompt },
      ...images.map(image => ({ type: "image", source: { type: "base64", media_type: image.mime, data: image.data } })),
    ])),
  });
}
