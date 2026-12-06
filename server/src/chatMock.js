// The Mock chat agent (rule 31): a fully OFFLINE interpreter that speaks as Dot, Mark's travel
// agent, and drives the SAME tool-call door the console drives. The chat's one tool is a tools/call
// through the PEP: it maps the visitor's words to (tool, args) from the lab's own Try-this cases and
// hands them to the route's caller, which POSTs /api/tools/call?envelope=1 — the PEP and Cedar
// decide, never the chat. The chat does not sign personas in (the Home page does) and cannot
// approve a held call (the Approvals page does): it says so. No model in Mock; netguard stays at 0.
import { AGENT_LIMITS } from './chatAgent.js';

const HELP = [
  'I am Dot, the travel agent this demo acts for. I put tool calls through the policy enforcement point and tell you what it decided — allow, deny, or held for a person.',
  'Say: "Book me a normal fare" (allowed), "Book the big fare while I\'m away" (held for Priya on the Approvals page), "Pay this invoice" (denied: nobody here is in finance), "What can you call?" (the tool list my key exposes), or "What can you do?". Pick a persona on the sign-in page first; the calls ride your session.',
].join(' ');

// The lab's own Try-this asks, as (tool, args) pairs the console's cases use. The pack's tools and
// arg defaults are the source of truth; the chat invents no tool.
const CASES = [
  { id: 'normal-fare', re: /normal fare|book (me )?a (fare|flight)|book a normal/i, tool: 'book_fare', args: { flightId: 'FL200', amount: 800 } },
  { id: 'large-fare', re: /big fare|large fare|while i'?m away|unattended|rebook (me|it) yourself/i, tool: 'book_fare', args: { flightId: 'FL200', amount: 2400 }, agent: true },
  { id: 'over-cap', re: /over the (hard )?cap|12000|over cap/i, tool: 'book_fare', args: { flightId: 'FL200', amount: 12000 } },
  { id: 'pay-invoice', re: /pay (this |the )?invoice|pay an invoice|ground.handling/i, tool: 'pay_invoice', args: { invoiceId: 'INV-1001', amount: 250 } },
  { id: 'search', re: /search (flights|fares)|find (a )?flight|schedules/i, tool: 'search_flights', args: { query: 'SFO to JFK' } },
];

export function interpret(message) {
  const m = String(message ?? '');
  const hit = CASES.find((c) => c.re.test(m));
  if (hit) return { kind: 'call', caseId: hit.id, tool: hit.tool, args: hit.args, asAgent: hit.agent === true };
  if (/what can you call|tools list|what tools|your tools/i.test(m)) return { kind: 'tools' };
  if (/what can you do|^help\b|what do you do/i.test(m)) return { kind: 'help' };
  if (/approv/i.test(m)) return { kind: 'self-approve' };
  return { kind: 'help' };
}

/**
 * One mock chat turn. deps: { call } — the lab's own door: async ({ tool, args, asAgent }) ->
 * { outcome, rule?, reason?, rules? }, exactly what /api/tools/call?envelope=1 returns for the
 * signed-in session. The chat never touches the PEP directly and never decides.
 * Returns { reply, ok, run } or { error: { status, code, message } }.
 */
export function mockTurn({ message }, deps = {}) {
  if (typeof message !== 'string') return { error: { status: 400, code: 'bad_message', message: 'message must be text.' } };
  if (message.length > AGENT_LIMITS.messageChars) return { error: { status: 400, code: 'bad_message', message: `A message longer than ${AGENT_LIMITS.messageChars} characters is refused.` } };
  const trimmed = message.trim();
  if (!trimmed) return { error: { status: 400, code: 'bad_message', message: 'The message is empty.' } };
  if (typeof deps.call !== 'function') return { error: { status: 500, code: 'internal_error', message: 'The chat is not wired to the lab\'s tool door.' } };

  const plan = interpret(trimmed);
  if (plan.kind === 'help') return { reply: HELP, ok: false, run: null };

  // The chat cannot approve: the Approvals page is the decider (the requester never gets decide).
  if (plan.kind === 'self-approve') {
    return {
      ok: false,
      reply: 'I cannot approve a held call — that decision belongs to a person, on the Approvals page (Priya, the duty supervisor, answers them there). I just wait, like the policy says.',
      run: null,
    };
  }

  // Tools the session exposes, quoted from the door's own tools/list (never a literal).
  // The route wires `tools` from /api/tools.
  if (plan.kind === 'tools') {
    const names = (deps.tools ?? []).map((t) => t.name);
    if (!names.length) return { ok: false, reply: 'I could not read the tool list just now — the door answered empty. Try again.', run: null };
    return {
      ok: true,
      reply: `The tools my session exposes: ${names.join(', ')}. What each call may do is the policy's call, not mine — put one through me and I will tell you what the enforcement point decided.`,
      run: null,
    };
  }

  // The one tool call: through the same door as the console. The PEP decides; the chat relays.
  // deps.call is synchronous here (runToolCall): the envelope body comes straight back.
  const result = deps.call({ tool: plan.tool, args: plan.args, asAgent: plan.asAgent });
  if (result && typeof result.then === 'function') return result.then((out) => finish(out, plan));
  return finish(result, plan);
}

function finish(out, plan) {
  if (!out || typeof out.outcome !== 'string') {
    return { ok: false, reply: 'The door did not answer with an outcome — nothing was decided. Nothing is claimed.', run: null };
  }
  const rule = out.rule ?? (Array.isArray(out.rules) ? out.rules.find((r) => r && r.id)?.id : null) ?? null;
  const run = { tool: plan.tool, outcome: out.outcome, rule, reason: out.reason ?? null, runId: out.runId ?? null };
  if (out.outcome === 'allow') {
    return { ok: true, reply: `Allowed: the enforcement point permitted ${plan.tool}${plan.asAgent ? ' as my unattended call' : ''} (${rule ?? 'the matching rule'}). Done — the tool ran.`, run };
  }
  if (out.outcome === 'hold') {
    return {
      ok: false,
      reply: `Held: the policy wants a person for ${plan.tool}${plan.asAgent ? ' (my unattended call)' : ''} (${rule ?? 'the hold rule'}). Priya, the duty supervisor, answers held calls on the Approvals page — I cannot approve my own ask.`,
      run,
    };
  }
  return {
    ok: false,
    reply: `Denied: the enforcement point refused ${plan.tool} (${rule ?? 'default-deny'}). ${out.reason ?? 'The policy said no, and an approval cannot change this.'}`,
    run,
  };
}
