import { dispatch } from "./runtime/forgeax-dispatcher.js";
import { personaAnswerSystem, validateInput } from "./runtime/inbound-answer.js";

try {
  let input = "";
  process.stdin.setEncoding("utf8");
  for await (const chunk of process.stdin) {
    input += chunk;
    if (Buffer.byteLength(input) > 17 * 1024 * 1024) throw Error("Dispatcher input exceeds size limit");
  }
  const message = validateInput(JSON.parse(input));
  const result = await dispatch(message, {
    systemText: personaAnswerSystem("You are a concise English-language personal assistant dispatcher."),
  });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Dispatcher failed");
  process.exitCode = 1;
}
