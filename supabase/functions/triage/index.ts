// Desk triage agent: Supabase Edge Function (Deno).
// Reads a saved link (or a plain note), looks at the page title and description,
// and asks Claude what it is and what Somesh should do next. Returns strict JSON.
//
// Secrets (supabase secrets set ...):
//   ANTHROPIC_API_KEY   required
//   DESK_OWNER_EMAIL    optional, only this signed-in user may call the agent
//   DESK_MODEL          optional, defaults to claude-opus-5-5

import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = Deno.env.get("DESK_MODEL") ?? "claude-opus-5-5";
const KINDS = ["job", "lead", "learn", "read", "tool", "person", "meeting", "doc", "task", "idea", "decision", "note"] as const;
const STAGES = ["saved", "applied", "interview", "offer", "closed", "none"] as const;

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const SYSTEM = `You are the triage agent inside "Desk", the private task system of Somesh Shukla.
Somesh is a full-stack software developer in Indore, India: Java and Spring Boot backends, React front ends, PostgreSQL, Docker and AWS, plus AI agents and automations (Spring AI, Gemini, Claude, n8n, Python). About one year of professional experience. He is open to remote full-time roles, contracts and freelance projects, and he runs ShikshaSync, a school platform.

He forwards you things he saved: job links, LinkedIn posts, Instagram reels, YouTube videos, GitHub repos, articles, WhatsApp forwards, and plain notes, decisions or ideas.
For each one, decide:
- kind: job (a specific role to apply to), lead (a post or message about hiring where he should reach out), learn (a video or reel worth learning from), read (an article), tool (a repo or product to try), person (a profile to connect with), meeting, doc, task, idea, decision (a decision or opinion he is recording), note.
- next_action: the single next physical action, starting with a verb, under 90 characters, concrete enough to do in one sitting.
- actions: 2 to 5 short follow-up steps in order.
- priority: 1 (today), 2 (this week) or 3 (someday).
- due_in_days: when the next action should happen, in days from today; -1 if there is no date.
- stage: for job and lead use "saved"; otherwise "none".
- fit_score and fit_reason: only for job and lead. Score 0 to 100 for how well the role matches his skills and experience level, and one honest sentence why. Use 0 and "" for anything else.
- title: a clean human title (role and company for jobs). summary: one sentence on what it is.
- tags: up to 4 short lowercase tags.
- why: one short sentence explaining the call.

Be honest: if a role needs 5+ years or a stack he does not use, say so in fit_reason and lower the score. If the page could not be read, work from the URL and the text. Never invent company names or details that are not in the input.`;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["kind", "title", "summary", "next_action", "actions", "priority", "due_in_days", "stage", "fit_score", "fit_reason", "tags", "why"],
  properties: {
    kind: { type: "string", enum: [...KINDS] },
    title: { type: "string" },
    summary: { type: "string" },
    next_action: { type: "string" },
    actions: { type: "array", items: { type: "string" } },
    priority: { type: "integer", enum: [1, 2, 3] },
    due_in_days: { type: "integer" },
    stage: { type: "string", enum: [...STAGES] },
    fit_score: { type: "integer" },
    fit_reason: { type: "string" },
    tags: { type: "array", items: { type: "string" } },
    why: { type: "string" },
  },
};

// Only fetch public http(s) pages, never internal addresses.
function safeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    const h = u.hostname;
    if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || h.includes(":")) return null;
    return u;
  } catch {
    return null;
  }
}

async function readPage(raw: string): Promise<string> {
  const u = safeUrl(raw);
  if (!u) return "";
  try {
    const r = await fetch(u, {
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "Mozilla/5.0 (compatible; DeskTriage/1.0)", accept: "text/html" },
    });
    if (!r.ok || !(r.headers.get("content-type") ?? "").includes("html")) return "";
    const html = (await r.text()).slice(0, 250_000);
    const meta = (name: string) =>
      html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']+)`, "i"))?.[1] ?? "";
    const title = html.match(/<title[^>]*>([^<]{1,300})<\/title>/i)?.[1] ?? "";
    const body = html
      .replace(/<(script|style|noscript|svg)[\s\S]*?<\/\1>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;|&amp;|&#\d+;/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 3000);
    return [
      `Page title: ${meta("og:title") || title}`,
      `Description: ${meta("og:description") || meta("description")}`,
      `Text: ${body}`,
    ].join("\n");
  } catch {
    return "";
  }
}

const anthropic = new Anthropic(); // reads ANTHROPIC_API_KEY

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);

  // The platform already rejects calls without a valid user JWT. Optionally pin it to one owner.
  const owner = Deno.env.get("DESK_OWNER_EMAIL");
  if (owner) {
    const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    });
    const { data } = await sb.auth.getUser();
    if (data.user?.email?.toLowerCase() !== owner.toLowerCase()) return json({ error: "not allowed" }, 403);
  }

  let body: { text?: string; url?: string; hint?: { kind?: string; next_action?: string } };
  try {
    body = await req.json();
  } catch {
    return json({ error: "bad json" }, 400);
  }
  const text = String(body.text ?? "").slice(0, 4000);
  const url = String(body.url ?? "").slice(0, 2000);
  if (!text && !url) return json({ error: "empty" }, 400);

  const page = url ? await readPage(url) : "";
  const today = new Date().toISOString().slice(0, 10);
  const input = [
    `Today: ${today}`,
    url ? `URL: ${url}` : "No URL.",
    `What he saved or wrote:\n${text}`,
    page ? `\nWhat the page says:\n${page}` : url ? "\nThe page could not be read." : "",
    body.hint?.kind ? `\nThe rule-based first guess was "${body.hint.kind}": ${body.hint.next_action ?? ""}` : "",
  ].join("\n");

  try {
    const res = await anthropic.beta.messages.create({
      model: MODEL,
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      messages: [{ role: "user", content: input }],
    });

    if (res.stop_reason === "refusal" || res.stop_reason === "max_tokens") {
      return json({ error: `model stopped: ${res.stop_reason}` }, 422);
    }
    const block = res.content.find((b) => b.type === "text");
    if (!block || block.type !== "text") return json({ error: "no answer" }, 502);

    const out = JSON.parse(block.text);
    if (!KINDS.includes(out.kind)) return json({ error: "bad kind" }, 502);
    const due = Number.isInteger(out.due_in_days) && out.due_in_days >= 0 && out.due_in_days < 366
      ? new Date(Date.now() + out.due_in_days * 864e5).toISOString().slice(0, 10)
      : null;
    const isJob = out.kind === "job" || out.kind === "lead";

    return json({
      kind: out.kind,
      title: String(out.title).slice(0, 140),
      summary: String(out.summary).slice(0, 300),
      next_action: String(out.next_action).slice(0, 140),
      actions: (out.actions as string[]).slice(0, 5).map((s) => String(s).slice(0, 140)),
      priority: [1, 2, 3].includes(out.priority) ? out.priority : 2,
      due,
      stage: isJob ? "saved" : null,
      fit: isJob ? { score: Math.max(0, Math.min(100, out.fit_score | 0)), reason: String(out.fit_reason).slice(0, 240) } : null,
      tags: (out.tags as string[]).slice(0, 4).map((t) => String(t).toLowerCase().slice(0, 24)),
      why: String(out.why).slice(0, 200),
      model: res.model,
    });
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: "rate limited, try again in a minute" }, 429);
    if (err instanceof Anthropic.AuthenticationError) return json({ error: "ANTHROPIC_API_KEY is missing or wrong" }, 500);
    if (err instanceof Anthropic.APIError) return json({ error: `Claude API error ${err.status}` }, 502);
    if (err instanceof SyntaxError) return json({ error: "answer was not valid JSON" }, 502);
    return json({ error: "triage failed" }, 500);
  }
});
