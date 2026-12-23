export const dynamic = "force-dynamic";
export const maxDuration = 60;

function config() {
  const key = process.env.ARENA_API_KEY;
  const base = (process.env.ARENA_API_BASE_URL || "").replace(/\/+$/, "");
  const model = process.env.ARENA_MODEL || "";
  const missing: string[] = [];
  if (!key) missing.push("ARENA_API_KEY");
  if (!base) missing.push("ARENA_API_BASE_URL");
  if (!model) missing.push("ARENA_MODEL");
  return { key, base, model, missing };
}

// Secure server-side proxy: the browser never sees the API key.
export async function POST(req: Request) {
  const cfg = config();
  if (cfg.missing.length) {
    return Response.json(
      { error: `AI core not configured. Missing environment variable(s): ${cfg.missing.join(", ")}`, code: "NOT_CONFIGURED" },
      { status: 503 },
    );
  }
  let body: { messages?: unknown[]; tools?: unknown[] };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  try {
    const payload: Record<string, unknown> = {
      model: cfg.model,
      messages: body.messages ?? [],
      temperature: 0.6,
    };
    if (body.tools && body.tools.length) {
      payload.tools = body.tools;
      payload.tool_choice = "auto";
    }
    const res = await fetch(`${cfg.base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${cfg.key}` },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(55000),
    });
    const text = await res.text();
    if (!res.ok) {
      return Response.json({ error: `Upstream AI error ${res.status}: ${text.slice(0, 400)}`, code: "UPSTREAM" }, { status: 502 });
    }
    const data = JSON.parse(text);
    const msg = data?.choices?.[0]?.message;
    if (!msg) return Response.json({ error: "Upstream returned no message", code: "UPSTREAM" }, { status: 502 });
    return Response.json({ message: msg, model: data.model ?? cfg.model });
  } catch (e) {
    return Response.json({ error: `AI request failed: ${String(e)}`, code: "NETWORK" }, { status: 502 });
  }
}

export async function GET() {
  const cfg = config();
  return Response.json({
    configured: cfg.missing.length === 0,
    missing: cfg.missing,
    model: cfg.model || null,
  });
}
