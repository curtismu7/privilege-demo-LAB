// The agent landing page (rule 31, sweep §5): the chat is the view the lab opens on. Dot, the
// travel agent, drives the SAME tool-call door the console drives — one POST /api/chat, the PEP
// (Cedar) decides, and the reply quotes the outcome and rule. The console, approvals, policies and
// the rest stay as pages; the sign-in page keeps its persona picker (the chat rides that session).
import ChatPanel from "../chat-agent/ChatPanel";
import { useSession } from "../session";
import { usePack } from "../pack";
import { useCastName } from "../customer";
import { api } from "../api";
import { PERSONAS } from "../api";
import { useEffect, useState } from "react";

// Starters in the visitor's words — the lab's Try-this asks, as Dot would say them.
const CHAT_STARTERS = [
  "Book me a normal fare",
  "Book the big fare while I'm away",
  "Pay this invoice",
  "What can you call?",
];

const CHAT_NOTE = {
  mock: "SIMULATED agent (Dot, the travel agent). No model is called: it reads your message and puts one tool call through the same enforcement point the console uses, then quotes the outcome and rule. It rides your signed-in persona; it never approves a held call.",
  real: "REAL agent (Dot). Each message calls the model through the Anthropic API (billed to the key in the lab's settings); every tool call it makes still goes through this lab's enforcement point, and a held call is decided by a person on the Approvals page.",
};

// The kit's onSend spreads its return into the agent message: adapt the API's { ok, status, body }
// to { text, run, error } — an error status renders as a chat error line, never a thrown promise.
async function chatSend(message) {
  const r = await api("/api/chat", { method: "POST", body: { message } });
  if (r.status === 401) return { error: true, text: "Pick a persona on the sign-in page first: my calls ride your session, and there is none yet." };
  if (!r.ok) return { error: true, text: r.data?.message || r.data?.error || `The chat failed (HTTP ${r.status}).` };
  const run = r.data?.run
    ? { ...r.data.run, ok: r.data.run.outcome === "allow", headline: r.data.run.outcome, detail: r.data.run.rule ?? r.data.run.tool }
    : null;
  return { text: r.data.reply ?? "", run };
}

export default function AgentPage() {
  const { me } = useSession();
  const pack = usePack();
  const castName = useCastName();
  const name = me?.name ?? PERSONAS[me?.persona]?.name ?? null;
  // The panel's mode comes from /api/chat/meta: Mock until the Real loop is configured. The kit
  // fetches meta itself for the key-missing how-to; this drives the chip and note.
  const [meta, setMeta] = useState(null);
  useEffect(() => { api("/api/chat/meta").then((r) => setMeta(r.ok ? r.data : null)).catch(() => setMeta(null)); }, []);
  // The persona's name lands in the greeting; the chat itself rides the session like the console.
  return (
    <main className="page">
      <h1>Agent</h1>
      <p className="lede">
        {name
          ? <>Dot acts for <strong>{castName(me.persona, name)}</strong>. Every tool call goes through the policy enforcement point — allow, deny, or held for a person.</>
          : <>Dot is the travel agent this demo acts for. Sign in as a persona (the <a href="/">Sign in</a> page) and every call here rides that session's policy.</>}
      </p>
      <ChatPanel
        mode={meta?.agent?.configured ? "real" : "mock"}
        starters={CHAT_STARTERS}
        note={CHAT_NOTE}
        onSend={chatSend}
      />
    </main>
  );
}
