import assert from "node:assert/strict";
import { once } from "node:events";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { test } from "node:test";
import { dispatch } from "../dist/runtime/forgeax-dispatcher.js";

const message = text => ({ version: 1, test: true, message: text, context: [], facts: {} });

test("default backend requires a credential for model turns only", async () => {
  assert.equal((await dispatch(message("Hi"), {}, {})).reply, "Hi.");
  await assert.rejects(dispatch(message("Explain the plan."), {}, {}), /DISPATCHER_OPENAI_API_KEY/);
  await assert.rejects(dispatch(message("Explain the plan."), {}, {
    DISPATCHER_OPENAI_API_KEY: "synthetic",
    DISPATCHER_OPENAI_BASE_URL: "https://example.invalid/v1",
    DISPATCHER_FORGEAX_MODULE: "/nonexistent/forgeax-fixture.mjs",
  }), /SDK is unavailable/);
});

test("a caller can still supply its own backend", async () => {
  const answer = await dispatch(message("Explain the plan."), {
    run: async () => ({
      value: { reply: "We should review the draft first.", needsManagement: false },
      model: "fixture", turns: 1, raw: {},
    }),
  }, {});
  assert.equal(answer.model, "fixture");
});

test("the startup command uses a real async ForgeaX SDK with a loopback provider", {
  skip: !process.env.TEST_FORGEAX_MODULE,
}, async t => {
  const requests = [];
  const expected = {
    reply: "This draft needs a review.",
    needsManagement: true,
    followup: { mode: "delegate_main", topic: "Review draft" },
  };
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    requests.push({ path: req.url, body: JSON.parse(body) });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const event = { model: "gpt-6.1-terra", choices: [{ index: 0, delta: { content: JSON.stringify(expected) }, finish_reason: "stop" }] };
    res.end("data: " + JSON.stringify(event) + "\n\ndata: [DONE]\n\n");
  });
  t.after(() => server.close());
  server.listen(0, "127.0.0.1");
  await once(server, "listening");

  const child = spawn(process.execPath, ["dist/cli.js"], {
    env: {
      ...process.env,
      DISPATCHER_FORGEAX_MODULE: process.env.TEST_FORGEAX_MODULE,
      DISPATCHER_OPENAI_BASE_URL: "http://127.0.0.1:" + server.address().port + "/v1",
      DISPATCHER_OPENAI_API_KEY: "synthetic-loopback-only",
    },
  });
  child.stdin.end(JSON.stringify({
    ...message("Send this draft to the review agent."),
    facts: { followupPipeline: { enabled: true } },
  }));
  const [stdout, stderr, [code]] = await Promise.all([
    new Response(child.stdout).text(), new Response(child.stderr).text(), once(child, "close"),
  ]);
  assert.equal(code, 0, stderr);
  const result = JSON.parse(stdout);
  assert.equal(result.reply, expected.reply);
  assert.deepEqual(result.followup, expected.followup);
  assert.equal(result.executionAuthorizedByService, false);
  assert.equal(result.runtime.executionMode, "async");
  assert.equal(result.runtime.packageVersion, "0.1.18");
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, "/v1/chat/completions");
  assert.equal(requests[0].body.model, "gpt-6.1-terra");
  assert.equal(requests[0].body.reasoning_effort, "none");
  assert.equal((requests[0].body.tools ?? []).length, 0);
});
