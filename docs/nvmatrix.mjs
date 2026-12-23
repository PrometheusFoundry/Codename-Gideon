// NVIDIA candidate test matrix. Key from env, never printed. Minimal requests.
const key = (process.env.GIDEON_GIDEON_NVIDIA_API_KEY ?? "").trim();
if (!key) { console.log("GIDEON_GIDEON_NVIDIA_API_KEY missing"); process.exit(1); }
const base = "https://integrate.api.nvidia.com/v1";
const H = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

const cat = await fetch(`${base}/models`, { headers: H }).then((r) => r.json());
const ids = (cat.data ?? []).map((m) => m.id);
console.log(`catalog: ${ids.length} models`);
const pats = [/bolt/i, /lightning/i, /minimax/i, /deepseek-v4/i, /nemotron-3\.5/i, /gpt-oss-20b/i];
const hits = ids.filter((id) => pats.some((p) => p.test(id)));
console.log("matches:", hits.join(", "));

const only = process.argv.slice(2);
const test = only.length ? only : hits;
const tool = { type: "function", function: { name: "get_weather", description: "Weather for a city", parameters: { type: "object", properties: { city: { type: "string" } }, required: ["city"] } } };
const cases = {
  text: { messages: [{ role: "user", content: "Reply with exactly: OK" }], max_tokens: 400 },
  classify: { messages: [{ role: "user", content: "Classify this commit message as one word (fix, feat, docs, chore): 'Correct off-by-one in pager'. Answer with the word only." }], max_tokens: 400 },
  json: { messages: [{ role: "user", content: 'Return only JSON, no prose: {"status":"pass"|"fail","count":<int>} for: 3 tests ran, all passed.' }], max_tokens: 400 },
  tools: { messages: [{ role: "user", content: "What is the weather in Paris? Use the tool." }], tools: [tool], tool_choice: "auto", max_tokens: 400 },
};
const strip = (s) => String(s ?? "").replace(/<think>[\s\S]*?<\/think>/g, "").trim();
for (const model of test) {
  for (const [name, c] of Object.entries(cases)) {
    const t0 = Date.now();
    let out;
    try {
      const r = await fetch(`${base}/chat/completions`, { method: "POST", headers: H, body: JSON.stringify({ model, temperature: 0, stream: false, ...c }), signal: AbortSignal.timeout(60_000) });
      const rl = ["x-ratelimit-limit-requests", "x-ratelimit-remaining-requests", "retry-after"].map((h) => r.headers.get(h)).filter(Boolean).join("/");
      const txt = await r.text();
      if (!r.ok) out = `HTTP ${r.status} ${txt.slice(0, 120).replace(/\s+/g, " ")}`;
      else {
        const j = JSON.parse(txt), m = j.choices?.[0]?.message ?? {};
        let v = strip(m.content);
        if (name === "json") { try { JSON.parse(v.replace(/^```(json)?|```$/g, "").trim()); v = "valid " + v; } catch { v = "INVALID " + v; } }
        if (name === "tools") v = m.tool_calls?.length ? `tool_call ${m.tool_calls[0].function?.name}(${m.tool_calls[0].function?.arguments})` : `NO tool_call: ${v}`;
        out = `served=${j.model} ${v.slice(0, 80).replace(/\s+/g, " ")} tok=${j.usage?.total_tokens ?? "?"}${rl ? " rl=" + rl : ""}`;
      }
    } catch (e) { out = `ERR ${String(e).slice(0, 100)}`; }
    console.log(`${model} | ${name} | ${Date.now() - t0} ms | ${out}`);
  }
}
