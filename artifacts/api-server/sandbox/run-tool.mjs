// Sandbox child process: executes agent-generated tool code inside a QuickJS
// WebAssembly engine. The guest gets pure ECMAScript only — there is no
// process, require, import, fs, fetch, network, or any Node/host API inside
// the WASM isolate, so host access is impossible by construction (not by
// filtering). The child process itself is spawned with an empty environment
// and is SIGKILLed by the parent on timeout.
import { getQuickJS } from "quickjs-emscripten";

const EVAL_DEADLINE_MS = 2000;

let input = "";
process.stdin.on("data", (d) => (input += d));
process.stdin.on("end", async () => {
  let ok = false;
  let output = "";
  try {
    const { code, args } = JSON.parse(input);
    const QuickJS = await getQuickJS();
    const runtime = QuickJS.newRuntime();
    runtime.setMemoryLimit(64 * 1024 * 1024);
    runtime.setMaxStackSize(1024 * 1024);
    const deadline = Date.now() + EVAL_DEADLINE_MS;
    runtime.setInterruptHandler(() => Date.now() > deadline);
    const ctx = runtime.newContext();
    try {
      const argsJson = JSON.stringify(args ?? {})
        .replace(/\u2028/g, "\\u2028")
        .replace(/\u2029/g, "\\u2029");
      const src = `(async (args) => {\n${code}\n})(JSON.parse(${JSON.stringify(argsJson)}))`;
      const evalResult = ctx.evalCode(src, "tool.js");
      const promiseHandle = ctx.unwrapResult(evalResult);
      const settledPromise = ctx.resolvePromise(promiseHandle);
      promiseHandle.dispose();
      ctx.runtime.executePendingJobs();
      const settled = await settledPromise;
      const valueHandle = ctx.unwrapResult(settled);
      const value = ctx.dump(valueHandle);
      valueHandle.dispose();
      output =
        value === undefined
          ? "undefined"
          : typeof value === "string"
            ? value
            : JSON.stringify(value);
      ok = true;
    } finally {
      ctx.dispose();
      runtime.dispose();
    }
  } catch (err) {
    output = err && err.message ? String(err.message) : String(err);
  }
  process.stdout.write(JSON.stringify({ ok, output: String(output ?? "") }));
  process.exit(0);
});
