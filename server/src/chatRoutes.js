// The chat route (rule 31): POST /api/chat + GET /api/chat/meta, mounted before the /api 404 (the
// same Host check, same-origin writes and JSON limits as every route). The chat speaks as Dot, the
// travel agent, and drives the SAME tool-call door the console drives — app.runToolCall, the exact
// function /api/tools/call calls, on the caller's session and workspace. The PEP and Cedar decide;
// the chat relays. The chat never signs a persona in and never approves a held call.
// Mock answers from the offline interpreter (chatMock.js). Real keeps the same door and runs the
// shared loop (chatAgent.js) with this one tool when the key is set — without it 503 with the
// variable named, and Mock keeps working. No Privilege name is changed by any of this.
import { mockTurn } from './chatMock.js';
import { agentConfig, AgentError, AGENT_LIMITS } from './chatAgent.js';
import Anthropic from '@anthropic-ai/sdk';

const ENV_PREFIX = 'PRIVILEGE_DEMO';

export function mountChat(app, { getMode, env = process.env, authed, runToolCall, tools, netguardFetch }) {
  const mode = () => (getMode ? getMode() : 'mock');
  const door = (req, { tool, args, asAgent }) => {
    req.body = { tool, args, ...(asAgent ? { asAgent: true } : {}) };
    return runToolCall(req, { envelope: true }).body;
  };

  app.get('/api/chat/meta', (req, res) => {
    const cfg = agentConfig(env, { envPrefix: ENV_PREFIX });
    res.set('Cache-Control', 'no-store');
    res.json({
      mode: mode(),
      agent: { configured: cfg.configured, model: cfg.configured ? cfg.model : null, reason: cfg.configured ? null : cfg.reason },
      limits: { messageChars: AGENT_LIMITS.messageChars },
    });
  });

  app.post('/api/chat', authed({ trace: false, run: false }, async (req, res) => {
    const deps = {
      call: ({ tool, args, asAgent }) => door(req, { tool, args, asAgent }),
      tools: typeof tools === 'function' ? tools() : (tools ?? null),
    };
    const finish = (out) => {
      if (out.error) return res.status(out.error.status).json({ error: out.error.code, message: out.error.message });
      return res.json({ mode: mode(), reply: out.reply, ok: out.ok, ...(out.run ? { run: out.run } : {}) });
    };
    if (mode() !== 'real') return finish(mockTurn({ message: req.body?.message }, deps));
    const cfg = agentConfig(env, { envPrefix: ENV_PREFIX });
    if (!cfg.configured) return res.status(503).json({ error: 'agent_not_configured', message: cfg.reason });
    // Real: the shared loop with the lab's one tool — the same runToolCall door, this caller's session.
    // The model origin is reachable only through the lab's netguard: an SDK subclass whose fetch is
    // the netguard's fetchImpl (the vendored turn() accepts opts.sdk and constructs it with
    // ({ apiKey, timeout, maxRetries }); we add the netguard-routed fetch). In Mock the netguard
    // refuses the model origin before any socket, so Mock stays zero-outbound.
    const NetguardSdk = netguardFetch
      ? class extends Anthropic {
          constructor(opts) { super({ ...opts, fetch: netguardFetch }); }
        }
      : undefined;
    try {
      const out = await import('./chatAgent.js').then(({ turn }) => turn({ message: req.body?.message, history: req.body?.history }, {
        env, envPrefix: ENV_PREFIX,
        ...(NetguardSdk ? { sdk: NetguardSdk } : {}),
        system: 'You are Dot, a travel agent at the airline in this demo. Put tool calls through the enforcement point and report exactly what it decided. Never claim an approval you did not receive: a held call is decided by a person on the Approvals page.',
        runTool: {
          name: 'tools_call',
          description: 'Make one tool call as the signed-in persona (or as the unattended agent when unattended is true). The enforcement point decides allow, deny or hold.',
          input_schema: { type: 'object', properties: { tool: { type: 'string' }, args: { type: 'object' }, unattended: { type: 'boolean' } }, required: ['tool'] },
          run: async (a2) => {
            const body = door(req, { tool: String(a2.tool ?? '').slice(0, 80), args: a2.args && typeof a2.args === 'object' ? a2.args : {}, asAgent: a2.unattended === true });
            return body;
          },
        },
      }));
      return res.json({ mode: 'real', reply: out.reply, steps: out.steps, ...(out.stopped ? { stopped: out.stopped } : {}) });
    } catch (e) {
      if (e instanceof AgentError) return res.status(e.status).json({ error: e.code, message: e.message });
      throw e;
    }
  }));
}
