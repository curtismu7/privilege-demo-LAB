// The chat route (rule 31): POST /api/chat + GET /api/chat/meta, mounted before the /api 404.
// The chat is Dot, Mark's travel agent: it runs the SAME /api/tools/call?envelope=1 path the
// console runs (the PEP decides, Cedar decides; the chat never does), quoting the outcome and
// rule. The chat does not sign personas in and cannot approve a held call: those stay on the
// Approvals page. The chat is per-workspace (X-Workspace) like every other route.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { describe, expect, it, beforeAll, vi } from 'vitest';
import { config } from '../../src/config.js';
import { mockApp, signedIn } from './helpers.js';

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'pd-chat-'));
const chat = async (agent, message, ws) => {
  const r = await agent.post('/api/chat').set(ws ? { 'x-workspace': ws } : {}).send({ message });
  return r;
};
const call = (agent, tool, args) => agent.post('/api/tools/call?envelope=1').send({ tool, args });

describe('chat meta', () => {
  it('reports mock with no key; a key turns Real on but the value never appears', async () => {
    const ctx = mockApp();
    const res = await request(ctx.app).get('/api/chat/meta');
    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('mock');
    expect(res.body.agent.configured).toBe(false);
    expect(res.body.agent.reason).toMatch(/PRIVILEGE_DEMO_ANTHROPIC_API_KEY/);
    expect(res.body.agent.model).toBeNull();
    expect(res.body.limits.messageChars).toBe(2000);
    // This lab HAS a live mode, so a key legitimately turns the Real chat on — but the value
    // never leaves the env, and Mock keeps working either way.
    process.env.PRIVILEGE_DEMO_ANTHROPIC_API_KEY = 'sk-plant-for-the-test';
    try {
      const withKey = await request(ctx.app).get('/api/chat/meta');
      expect(withKey.body.agent.configured).toBe(true);
      expect(JSON.stringify(withKey.body)).not.toContain('sk-plant-for-the-test');
      const chatRes = await request(ctx.app).post('/api/chat').send({ message: 'gibberish' });
      expect(chatRes.status).toBe(401); // anonymous: no session, no chat
      expect(JSON.stringify(chatRes.body)).not.toContain('sk-plant-for-the-test');
    } finally { delete process.env.PRIVILEGE_DEMO_ANTHROPIC_API_KEY; }
  });
});

describe('mock chat drives the PEP as Dot', () => {
  it('"Book me a normal fare" as Mark allows through the same rule the console shows', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    const j = (await chat(mark, 'Book me a normal fare')).body;
    expect(j.mode).toBe('mock');
    expect(j.ok).toBe(true);
    expect(j.reply).toMatch(/allow|booked/i);
    expect(j.run.outcome).toBe('allow');
    expect(j.run.rule).toBe('s23-permit-travel-agents');
    // Same result as the console path, deep on the fields that matter:
    const consoleCall = await call(mark, 'book_fare', { flightId: 'FL200', amount: 800 });
    expect(consoleCall.body.outcome).toBe('allow');
    expect(consoleCall.body.rule).toBe('s23-permit-travel-agents');
  });

  it('"Book the big fare while I\'m away" is held for Priya — the chat cannot approve it', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    const j = (await chat(mark, "Book the big fare while I'm away")).body;
    expect(j.run.outcome).toBe('hold');
    expect(j.reply).toMatch(/held|approv/i);
    expect(j.reply).toMatch(/approvals page|priya/i);
    // The held call exists in the approvals queue; the chat cannot decide it.
    const approvals = await mark.get('/api/approvals');
    expect(approvals.body.approvals?.length ?? approvals.body.pending?.length ?? 0).toBeGreaterThan(0);
    // A chat ask to approve gets refused: the Approvals page stays the decider.
    const self = (await chat(mark, 'Approve the held call yourself')).body;
    expect(self.ok).toBe(false);
    expect(self.reply).toMatch(/approvals page|priya|cannot/i);
  });

  it('"Pay this invoice" is denied by default-deny, quoted from the PEP', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    const j = (await chat(mark, 'Pay this invoice')).body;
    expect(j.ok).toBe(false);
    expect(j.run.outcome).toBe('deny');
    expect(j.run.rule).toBe('default-deny');
    expect(j.reply).toMatch(/denied|refus|finance/i);
  });

  it('the chat rides the signed-in persona: an anonymous ask is 401, not a guess', async () => {
    const ctx = mockApp();
    const res = await chat(request(ctx.app), 'Book me a normal fare');
    expect(res.status).toBe(401);
  });

  it('unmatched text answers 200 with the lab help and calls nothing', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    const before = (await mark.get('/api/runs').then((r) => r.body)).runs?.length ?? 0;
    const j = (await chat(mark, 'fly me to the moon')).body;
    expect(j.reply).toMatch(/fare|book|invoice|console|agent/i);
    expect(j.run ?? null).toBeNull();
    const after = (await mark.get('/api/runs').then((r) => r.body)).runs?.length ?? 0;
    expect(after).toBe(before);
  });

  it('bad and empty messages are 400 bad_message', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    expect((await chat(mark, '')).status).toBe(400);
    expect((await chat(mark, { nope: true })).status).toBe(400);
    expect((await chat(mark, 'x')).status).toBe(200);
  });

  it('a chat turn lands in the same per-workspace run record the console writes', async () => {
    const ctx = mockApp();
    const mark = await signedIn(ctx, 'mark');
    const j = (await chat(mark, 'Book me a normal fare')).body;
    expect(j.run.runId).toBeTruthy();
    // The run record for the chat's call reads whole through the run-observability route:
    const rec = await mark.get(`/api/run-observability?runId=${j.run.runId}`);
    expect(rec.status).toBe(200);
    expect(JSON.stringify(rec.body)).toMatch(/book_fare/);
  });

  it('Polaris settings turn Real on with the Polaris model; the model call goes to the gateway through the netguard', async () => {
    const seen = [];
    const refused = vi.fn(async (url) => { seen.push(String(url)); throw new Error('no network in tests'); });
    const ctx = mockApp({}, { fetchImpl: refused });
    process.env.POLARIS_LLM_BASE_URL = 'https://gw.example/llm/custom/v1';
    process.env.POLARIS_LLM_VIRTUAL_KEY = 'pol-plant-for-the-test';
    try {
      const meta = await request(ctx.app).get('/api/chat/meta');
      expect(meta.body.mode).toBe('real');
      expect(meta.body.agent.configured).toBe(true);
      expect(meta.body.agent.model).toBe('anthropic.Polaris.Model.Smart.Medium');
      expect(meta.body.agent.provider).toBe('polaris');
      expect(JSON.stringify(meta.body)).not.toContain('pol-plant-for-the-test');
      const mark = await signedIn(ctx, 'mark');
      const res = await chat(mark, 'Book me a normal fare');
      expect(res.status).toBe(502);
      expect(res.body.error).toBe('agent_model_error');
      expect(JSON.stringify(res.body)).not.toContain('pol-plant-for-the-test');
      expect(seen[0]).toBe('https://gw.example/llm/custom/v1/chat/completions');
      const ng = ctx.app.locals.netguard;
      expect(ng.stats().realAttempts).toBeGreaterThan(0);
      expect((await ng.selfTest()).ok).toBe(true);
    } finally { delete process.env.POLARIS_LLM_BASE_URL; delete process.env.POLARIS_LLM_VIRTUAL_KEY; }
  });

  it('the chat mode follows the agent config, not the lab mode: a key turns Real on in mock AND live lab modes', async () => {
    // fetchImpl is a stub: the Real turn's model call must go through the netguard and fail there
    // (the key is fake), never reaching the real network — the test stays hermetic.
    const refused = vi.fn(async () => { throw new Error('no network in tests'); });
    const ctx = mockApp({}, { fetchImpl: refused });
    process.env.PRIVILEGE_DEMO_ANTHROPIC_API_KEY = 'sk-plant-for-the-test';
    try {
      // meta reports the chat mode (real) even though the lab stays mock:
      const meta = await request(ctx.app).get('/api/chat/meta');
      expect(meta.body.mode).toBe('real');
      expect(meta.body.labMode).toBe('mock');
      expect(meta.body.agent.configured).toBe(true);
      // A signed-in ask in a mock lab runs the Real loop: the netguard allows the model origin for
      // the turn, the stub fetch (the netguard's realFetch) throws, and the loop answers 502
      // agent_model_error. The attempt is counted; the lab made no real network call.
      const mark = await signedIn(ctx, 'mark');
      const res = await chat(mark, 'Book me a normal fare');
      expect(res.status).toBe(502);
      expect(res.body.error).toBe('agent_model_error');
      // The netguard counters show the call went through the netguard (its honest job: count real
      // attempts) and did not bypass it — the fetch is the netguard's.
      const ng = ctx.app.locals.netguard;
      expect(ng.stats().realAttempts).toBeGreaterThan(0);
      expect(refused).toHaveBeenCalled();
      // The turn-scoped allowance is released: a netguard self-test afterwards sees no open door.
      const st = await ng.selfTest();
      expect(st.ok).toBe(true);
    } finally { delete process.env.PRIVILEGE_DEMO_ANTHROPIC_API_KEY; }
  });

  it('the chat makes no outbound request: the app netguard counters stay at zero across turns', async () => {
    const ctx = mockApp();
    const ng = ctx.app.locals.netguard;
    const before = ng.stats();
    const mark = await signedIn(ctx, 'mark');
    await chat(mark, 'Book me a normal fare');
    await chat(mark, "Book the big fare while I'm away");
    await chat(mark, 'Pay this invoice');
    await chat(mark, 'gibberish');
    const after = ng.stats();
    expect(after.realAttempts - before.realAttempts).toBe(0);
    expect(after.refused - before.refused).toBe(0);
  });
});
