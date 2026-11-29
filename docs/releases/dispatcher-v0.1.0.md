# Dispatcher v0.1.0 release verification

The default CLI entry uses the ForgeaX CLI SDK in async mode for model turns. It requests `gpt-6.1-terra` with `reasoning_effort=none`. The `inboundAnswer` library entry continues to accept a caller-provided `run` adapter.

The default entry requires an authorized ForgeaX CLI SDK 0.1.18 build with OpenAI-compatible fetcher support, an OpenAI-compatible Terra service base URL, and a service credential. The public npm registry currently lacks this SDK version. Configure the SDK's built ESM entry with `DISPATCHER_FORGEAX_MODULE` when it cannot be resolved as `@forgeax/cli`. See the [startup instructions](../../README.md#start-with-forgeax-cli-and-terra).

| Check | Scope |
| --- | --- |
| Clean installation, TypeScript build and default test suite | The clean-install run passed 8 tests covering local replies, injected model adapters, evidence handling and structured delegation proposals. The SDK fixture was skipped because the required SDK was unavailable. |
| Dependency audit | The candidate pins Zod to 4.6.7 for [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5). The audit found no known vulnerabilities in the clean install. |
| Actual SDK with local HTTP fixture | Run `TEST_FORGEAX_MODULE=/absolute/path/to/sdk/dist/index.js npm test`. The fixture checks async startup, the request model, reasoning effort, and the structured proposal. The test reports a skip when the authorized SDK is absent. |
| Live Terra service | Separate from the local fixture. Live provider access has not been verified for this release candidate. |
| Host dispatch | The dispatcher returns a proposal. Host authorization, target validation, and delivery are outside the fixture and need separate verification. |
