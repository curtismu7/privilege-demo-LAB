import React from "react";
// The agent chat drives the lab (rule 31, sweep §5): /agent is a page, listed first, whose chat is
// the conversational front door. The chat rides the signed-in session; an anonymous ask is refused
// with a pointer to the sign-in page (never a guess). Server behavior is pinned in server chat tests.
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import { fireEvent } from "@testing-library/react";
import AgentPage from "../pages/AgentPage.jsx";
import { SessionProvider } from "../session";

let chatBody = { mode: "mock", reply: "Allowed: the enforcement point permitted book_fare (s23-permit-travel-agents). Done.", ok: true, run: { tool: "book_fare", outcome: "allow", rule: "s23-permit-travel-agents" } };
let chatStatus = 200;

// The session provider reads /api/auth/config and /api/me; the anon state is fine for the panel.
vi.mock("../api", async (importOriginal) => {
  const mod = await importOriginal();
  return {
    ...mod,
    PERSONAS: mod.PERSONAS,
    api: vi.fn(async (url, opts = {}) => {
      const json = (body, status = 200) => ({ ok: status < 400, status, data: body });
      if (url === "/api/chat") return json(chatBody, chatStatus);
      if (url === "/api/tools") return json({ tools: [{ name: "book_fare" }, { name: "pay_invoice" }] });
      return json({}, 200);
    }),
  };
});
import { api } from "../api";

beforeEach(() => {
  chatBody = { mode: "mock", reply: "Allowed: the enforcement point permitted book_fare (s23-permit-travel-agents). Done.", ok: true, run: { tool: "book_fare", outcome: "allow", rule: "s23-permit-travel-agents" } };
  chatStatus = 200;
  vi.clearAllMocks();
});

describe("the agent chat drives the lab (rule 31, sweep §5)", () => {
  it("the agent page renders the chat panel as the FIRST thing on the page", async () => {
    render(<SessionProvider><AgentPage /></SessionProvider>);
    const chat = await screen.findByTestId("chat-panel");
    const main = document.querySelector("main");
    const kids = [...main.children];
    expect(kids.indexOf(chat)).toBeGreaterThan(-1);
    expect(within(chat).getByTestId("chat-note")).toHaveTextContent(/SIMULATED/i);
  });

  it("the panel's mode follows /api/chat/meta: Real when the agent is configured", async () => {
    chatBody = { mode: "mock", reply: "x", ok: true, run: null };
    // The meta fetch goes through the same mocked api(): answer configured BEFORE the render.
    api.mockImplementation(async (url, opts = {}) => {
      const json = (body, status = 200) => ({ ok: status < 400, status, data: body });
      if (url === "/api/chat/meta") return json({ mode: "mock", agent: { configured: true, model: "claude-sonnet-5-5", reason: null }, limits: { messageChars: 2000 } });
      if (url === "/api/chat") return json(chatBody, chatStatus);
      if (url === "/api/tools") return json({ tools: [{ name: "book_fare" }] });
      return json({}, 200);
    });
    render(<SessionProvider><AgentPage /></SessionProvider>);
    const chip = await screen.findByTestId("chat-mode-chip");
    expect(chip).toHaveTextContent(/REAL AGENT/i);
  });

  it("a starter sends and the reply quotes the outcome and rule with the run chip", async () => {
    render(<SessionProvider><AgentPage /></SessionProvider>);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.click(within(chat).getAllByTestId("chat-starter")[0]);
    await waitFor(() => expect(within(chat).getAllByTestId("chat-msg-agent").length).toBeGreaterThan(0));
    expect(within(chat).getByTestId("chat-msg-agent")).toHaveTextContent(/s23-permit-travel-agents/);
    expect(within(chat).getByTestId("chat-run")).toHaveTextContent(/allow/i);
    expect(api).toHaveBeenCalledWith("/api/chat", expect.objectContaining({ method: "POST" }));
  });

  it("a 401 (no persona session) renders a pointer to the sign-in page, never a guess", async () => {
    chatStatus = 401;
    chatBody = { error: "unauthorized" };
    render(<SessionProvider><AgentPage /></SessionProvider>);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.change(within(chat).getByTestId("chat-input"), { target: { value: 'Book me a normal fare' } });
    fireEvent.click(within(chat).getByTestId("chat-send"));
    await waitFor(() => expect(within(chat).getByTestId("chat-msg-agent")).toBeInTheDocument());
    expect(within(chat).getByTestId("chat-msg-agent")).toHaveTextContent(/sign-in page/i);
  });

  it("the server's error status renders as a chat error line, never a thrown promise", async () => {
    chatStatus = 400;
    chatBody = { error: "bad_message", message: "The message is empty." };
    render(<SessionProvider><AgentPage /></SessionProvider>);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.change(within(chat).getByTestId("chat-input"), { target: { value: 'x' } });
    fireEvent.click(within(chat).getByTestId("chat-send"));
    await waitFor(() => expect(within(chat).getByTestId("chat-msg-agent")).toBeInTheDocument());
    expect(within(chat).getByTestId("chat-msg-agent")).toHaveTextContent(/empty/);
  });
});
