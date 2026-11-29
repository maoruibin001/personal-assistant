# Personal Assistant Dispatcher

An English-language dispatcher core for personal assistants. It answers simple messages locally, uses a host-supplied model for other turns, and returns proposals for delegation or follow-up. It supports optional delivery evidence and source-checked proposals for the assistant's own views.

## Choose an entry point

- **`npm start`** runs the default ForgeaX CLI SDK in async mode for model-backed turns. It requests `gpt-6.1-terra` with `reasoning_effort=none`.
- **`inboundAnswer`** is the library entry point for a caller-supplied model adapter. It works with a clean install and does not load ForgeaX CLI.

Both entry points need Node.js 22 or later. Run `npm ci`, then `npm run build`.

## Start with ForgeaX CLI and Terra

Before starting, obtain all three prerequisites:

1. A ForgeaX CLI SDK 0.1.18 build that provides async sessions and OpenAI-compatible fetcher support. Obtain it through an authorized ForgeaX distribution. Public npm does not publish this version. Use the absolute path to the built ESM entry for `DISPATCHER_FORGEAX_MODULE`, or install the authorized SDK in this project so it resolves as `@forgeax/cli`.
2. The HTTPS base URL of an OpenAI-compatible service that offers `gpt-6.1-terra`. Set it as `DISPATCHER_OPENAI_BASE_URL`. The runtime appends `/chat/completions` to the API base. Plain HTTP is available for loopback tests.
3. An authorized service credential supplied as `DISPATCHER_OPENAI_API_KEY` by the process environment or a secret manager.

With those variables supplied by the host, run:

```sh
printf '%s\n' '{"version":1,"test":false,"message":"Ask the review agent to check the draft.","context":[],"facts":{"followupPipeline":{"enabled":true}}}' | npm start --silent
```

Standard output is one JSON result. A result containing `followup` is a proposal. The host validates the target, authorizes the action and handles delivery. Simple greetings and connectivity checks can be answered locally. Provider or SDK errors exit nonzero. The `test` input flag is metadata and does not suppress model requests.

Each CLI invocation handles one input and keeps its history in memory. The host supplies approved context from earlier messages. Run `npm test` for the clean-install suite. To include the actual ForgeaX SDK with the local HTTP fixture, run `TEST_FORGEAX_MODULE=/absolute/path/to/sdk/dist/index.js npm test`. The fixture exercises the startup adapter and structured proposal without a Terra service or a provider credential. See the [release verification notes](docs/releases/dispatcher-v0.1.0.md) for coverage.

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
