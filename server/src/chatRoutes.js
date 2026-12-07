// The chat route (rule 31): POST /api/chat + GET /api/chat/meta, mounted before the /api 404 (the
// same Host check, same-origin writes and JSON limits as every route). The chat speaks as Dot, the
// travel agent, and drives the SAME tool-call door the console drives — runToolCall, the exact
// function /api/tools/call calls, on the caller's session and workspace. The PEP and Cedar decide;
// the chat relays. The chat never signs a persona in and never approves a held call.
//
// Mode vocabulary: this lab's own mode is mock | live (the header toggle). The CHAT's mode is a
// separate question — mock loop vs Real loop — keyed on the agent configuration, not the auth
// mode: when the agent is configured (POLARIS_LLM_BASE_URL + POLARIS_LLM_VIRTUAL_KEY, Polaris through the
// Privilege gateway; else PRIVILEGE_DEMO_ANTHROPIC_API_KEY) the chat runs the shared loop (chatAgent.js)
// with this one tool, and meta reports agent.configured true. Without the key, Mock answers from
// the offline interpreter (chatMock.js) in both lab modes; 503 never happens (an unconfigured
// agent IS the mock). The model origin (cfg.origin: the gateway host, or api.anthropic.com) is netguard-allowed for the duration of a Real turn only
// (addAllowedOrigin, released in finally): in Mock the netguard refuses it before any socket, so
// Mock stays zero-outbound. No Privilege name is changed by any of this.
import { mockTurn } from './chatMock.js';
import { agentConfig, AgentError, AGENT_LIMITS } from './chatAgent.js';
import Anthropic from '@anthropic-ai/sdk';

const ENV_PREFIX = 'PRIVILEGE_DEMO';

export function mountChat(app, { getMode, env = process.env, authed, runToolCall, tools, netguard }) {
  const labMode = () => (getMode ? getMode() : 'mock');
  const chatMode = (cfg) => (cfg.configured ? 'real' : 'mock');
  const door = (req, { tool, args, asAgent }) => {
    req.body = { tool, args, ...(asAgent ? { asAgent: true } : {}) };
    return runToolCall(req, { envelope: true }).body;
  };

  app.get('/api/chat/meta', (req, res) => {
    const cfg = agentConfig(env, { envPrefix: ENV_PREFIX });
    res.set('Cache-Control', 'no-store');
    res.json({
      mode: chatMode(cfg),
      labMode: labMode(),
      agent: { configured: cfg.configured, model: cfg.configured ? cfg.model : null, provider: cfg.configured ? cfg.provider : null, reason: cfg.configured ? null : cfg.reason },
      limits: { messageChars: AGENT_LIMITS.messageChars },
    });
  });

  app.post('/api/chat', authed({ trace: false, run: false }, async (req, res) => {
    const cfg = agentConfig(env, { envPrefix: ENV_PREFIX });
    const deps = {
      call: ({ tool, args, asAgent }) => door(req, { tool, args, asAgent }),
      tools: typeof tools === 'function' ? tools() : (tools ?? null),
    };
    const finish = (out) => {
      if (out.error) return res.status(out.error.status).json({ error: out.error.code, message: out.error.message });
      return res.json({ mode: chatMode(cfg), reply: out.reply, ok: out.ok, ...(out.run ? { run: out.run } : {}) });
    };
    // Mock: the offline interpreter, in both lab modes (mock and live). The tool door is the same
    // runToolCall the console posts to; in live mode the caller's Bearer session drives it.
    if (!cfg.configured) return finish(mockTurn({ message: req.body?.message }, deps));
    // Real: the shared loop with the lab's one tool — the same runToolCall door, this caller's
    // session. The model origin is netguard-allowed for the duration of this turn only (released
    // in finally); the SDK's fetch is the netguard's fetchImpl, so even a mis-allowlisted origin
    // cannot leave the machine.
    netguard?.addAllowedOrigin?.(cfg.origin);
    const NetguardSdk = netguard?.fetchImpl
      ? class extends Anthropic {
          constructor(opts) { super({ ...opts, fetch: netguard.fetchImpl }); }
        }
      : undefined;
    try {
      const out = await import('./chatAgent.js').then(({ turn }) => turn({ message: req.body?.message, history: req.body?.history }, {
        env, envPrefix: ENV_PREFIX,
        ...(NetguardSdk ? { sdk: NetguardSdk } : {}),
        ...(netguard?.fetchImpl ? { fetchImpl: netguard.fetchImpl } : {}),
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
    } finally {
      netguard?.removeAllowedOrigin?.(cfg.origin);
    }
  }));
}
