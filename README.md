# Personal Assistant Dispatcher

An English-language dispatcher core for personal assistants. It answers simple messages locally, uses a host-supplied model for other turns, and returns proposals for delegation or follow-up. It supports optional delivery evidence and source-checked proposals for the assistant's own views.

## Run locally

Requires Node.js 22 or later.

```sh
npm ci
npm test
```

## Start with ForgeaX CLI and Terra

The startup command uses the ForgeaX CLI SDK in async mode for model-backed turns. It requests gpt-6.1-terra with reasoning effort set to none. Simple greetings and connectivity checks can be answered locally.

1. Build with `npm run build`.
2. Make a trusted ForgeaX CLI 0.1.18 SDK build with async and OpenAI-compatible fetcher support available. The default loader imports `@forgeax/cli` from the current project, or uses the built ESM entry at the absolute path in `DISPATCHER_FORGEAX_MODULE`. This exact compatible build is not currently available on the public npm registry. Obtain it through an authorized ForgeaX distribution.
3. Set `DISPATCHER_OPENAI_BASE_URL` and `DISPATCHER_OPENAI_API_KEY` through your environment or secret manager. The OpenAI-compatible provider must offer gpt-6.1-terra. Model-backed requests use your provider account and may incur charges.

```sh
printf '%s\\n' '{"version":1,"test":false,"message":"Ask the review agent to check the draft.","context":[],"facts":{"followupPipeline":{"enabled":true}}}' | npm start --silent
```

Standard output contains the dispatcher result as JSON. Provider and SDK configuration errors exit with a nonzero status. The dispatcher does not switch providers or models on failure. Each invocation handles one input and keeps session history in memory. The host supplies any approved context from earlier messages and decides whether to execute a proposed follow-up. The `test` input flag is metadata and does not suppress model requests.

Set `TEST_FORGEAX_MODULE` to the compatible SDK entry when running `npm test` to include the startup integration test against a local HTTP fixture. It verifies the actual SDK, async mode, model request, and structured result without requiring a paid model call.

## Integrate with a host

Build with `npm run build` and import `inboundAnswer` for a caller-supplied backend. This entry does not load ForgeaX CLI. The model adapter receives the bounded prompt and system contract and returns parsed JSON with model metadata. This example uses a local fixture and makes no network calls.

```js
import { inboundAnswer } from "./dist/runtime/inbound-answer.js";

const result = await inboundAnswer({
  version: 1,
  test: true,
  message: "Ask the review agent to check the draft.",
  context: [],
  facts: {},
}, {
  run: async (prompt, system, timeoutMs, effort) => ({
    value: {
      reply: "This draft needs a review.",
      needsManagement: true,
      followup: { mode: "delegate_main", topic: "Review the draft" },
    },
    model: "example-fixture",
    turns: 1,
    raw: {},
  }),
});

console.log(result.reply);
console.log(result.followup);
```

Supply runImages for image inputs and readEvidence for bounded delivery-record lookups. A host can pass personaAnswerSystem(customPrompt) as systemText to customize presentation while retaining the output contract. Keep account credentials, persona configuration, memory and message history in the host environment.

The host authenticates incoming events, filters facts before model calls, validates proposed targets, authorizes and executes work, and delivers replies. It also owns persistence and independent review of any proposed views. Treat model output as untrusted and never use a proposal as proof that an action occurred. This repository contains the dispatcher library; messaging gateways and desktop integrations are host responsibilities.

Licensed under the MIT License. The dispatcher core is adapted from Persona Agent Kit.
