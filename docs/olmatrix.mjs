// Local Ollama test matrix: same four cases as docs/nvmatrix.mjs. Usage: node docs/olmatrix.mjs <model> [...]
const tool = { type: "function", function: { name: "get_weather", description: "Weather for a city", parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } } };
const cases = {
  text: { messages: [{ role: "user", content: "Reply with exactly: OK" }] },
  classify: { messages: [{ role: "user", content: "Classify this commit message as one word (fix, feat, docs, chore): 'Correct off-by-one in pager'. Answer with the word only." }] },
  json: { messages: [{ role: "user", content: 'Return only JSON, no prose: {"status":"pass"|"fail","count":<int>} for: 3 tests ran, all passed.' }], format: "json" },
  tools: { messages: [{ role: "user", content: "What is the weather in Paris? Use the tool." }], tools: [tool] },
};
const strip = (s) => String(s ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
for (const model of process.argv.slice(2)) {
  for (const [name, c] of Object.entries(cases)) {
    const t0 = Date.now();
    let out;
    try {
      // think:false mirrors the NVIDIA setting; num_ctx 16384 is what Paddock's router sends.
      const r = await fetch("http://localhost:11434/api/chat", { method: "POST", body: JSON.stringify({ model, stream: false, think: false, options: { temperature: 0, num_ctx: 16384 }, ...c }), signal: AbortSignal.timeout(180_000) });
      const txt = await r.text();
      if (!r.ok) out = `HTTP ${r.status} ${txt.slice(0, 120)}`;
      else {
        const m = JSON.parse(txt).message ?? {};
        let v = strip(m.content);
        if (name === "json") { try { JSON.parse(v); v = "valid " + v; } catch { v = "INVALID " + v; } }
        if (name === "tools") v = m.tool_calls?.length ? `tool_call ${m.tool_calls[0].function?.name}(${JSON.stringify(m.tool_calls[0].function?.arguments)})` : `NO tool_call: ${v}`;
        out = v.slice(0, 80).replace(/\s+/g, " ");
      }
    } catch (e) { out = `ERR ${String(e).slice(0, 100)}`; }
    console.log(`${model} | ${name} | ${Date.now() - t0} ms | ${out}`);
  }
}
