// The default story is AirGuard Airlines, a fictional airline (spec: AI-DEMO-Standalone docs/specs/2026-11-28-airline-default-fleet.md).
import fs from "node:fs";
import path from "node:path";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { DEFAULTS, VERTICALS as SERVER_VERTICALS } from "../../../server/src/customer.js";
import AppShell from "../AppShell";
import { DEFAULT_CUSTOMER } from "../customer";
import tryThis from "../data/tryThis.generic.json";
import { fillAll, tokensIn } from "../story/fill";
import { DEFAULT_VERTICAL, STORIES, VERTICALS, verticalById, verticalFor } from "../story/stories";
import { PageStories } from "../story/StoryPanel";
import { reloadStoryPrefs } from "../story/useStoryPrefs";

const WEB = path.resolve(process.cwd(), "src");
// Wording of the other brands and verticals; none may reach the airline run.
const OLD_BRANDS = /Fabrikam|Northwind|Contoso|Harbor|Vellum|Skyline|Tessera|Acme|Meridian Journeys|Meridian Air|AeroGuard|the company|the bank/i;
const airline = verticalById("airlines");

beforeEach(() => { try { localStorage.clear(); } catch { /* none */ } act(() => reloadStoryPrefs()); });

describe("the airline is the default", () => {
  it("is airlines on the server, on the page and in the story lookup, and they agree", () => {
    expect(DEFAULT_VERTICAL).toBe("airlines");
    expect(DEFAULT_CUSTOMER.vertical).toBe("airlines");
    expect(DEFAULTS.vertical).toBe("airlines");
    expect(DEFAULT_CUSTOMER.name).toBe(DEFAULTS.name);
    expect(DEFAULT_CUSTOMER.name).toMatch(/AirGuard Airlines/);
    expect(airline.displayName).toBe("AirGuard Airlines");
    expect(airline.vocab.org).toBe("AirGuard Airlines");
  });
  it("an unknown or missing vertical falls back to the airline, without a crash", () => {
    expect(verticalById("nope").id).toBe("airlines");
    expect(verticalById(undefined).id).toBe("airlines");
    expect(verticalFor("generic", "nope").id).toBe("airlines");
    expect(verticalFor("generic", undefined).id).toBe("airlines");
  });
  it("the older verticals are still there and render their own brand", () => {
    expect(VERTICALS.map((v) => v.id).sort()).toEqual(["airlines", "banking", "generic"]);
    expect(SERVER_VERTICALS).toEqual(expect.arrayContaining(["generic", "airlines", "banking", "utility"]));
    expect(verticalFor("generic", "generic").displayName).toBe("Privilege demo LAB");
    expect(verticalFor("generic", "banking").displayName).toBe("Bank");
  });
});

describe("the airline run carries no other brand and no undefined token", () => {
  it("every story and try-this scenario fills with no missing marker and no old brand", () => {
    for (const s of [...STORIES, ...tryThis]) {
      const text = JSON.stringify(fillAll(s, airline));
      expect(text, `${s.id} in airlines`).not.toContain("⟨missing");
      expect(text, `${s.id} in airlines`).not.toMatch(OLD_BRANDS);
      for (const t of tokensIn(s)) expect(t.startsWith("vocab.") ? airline.vocab[t.slice(6)] : airline.cast[t]?.name, `{{${t}}}`).toBeTruthy();
    }
  });
  it("the airline pack itself names no old brand and no real airline, and only invented hosts", () => {
    const text = JSON.stringify(airline);
    expect(text).not.toMatch(OLD_BRANDS);
    expect(text).not.toMatch(/\b(american airlines|delta air|united airlines|lufthansa|emirates|ryanair|jetblue|southwest airlines|qantas|air france|british airways|klm|air canada|alaska airlines)\b/i);
    expect(text).not.toMatch(/https?:\/\//);
  });
  it("the shipped example config is the airline and carries no old brand", () => {
    const example = fs.readFileSync(path.join(WEB, "../../customer.config.example.json"), "utf8");
    expect(JSON.parse(example).vertical).toBe("airlines");
    expect(example).not.toMatch(OLD_BRANDS);
  });
});

describe("a fresh page with no config", () => {
  it("the header and the page title say AirGuard Airlines", () => {
    render(<AppShell><p>x</p></AppShell>);
    expect(screen.getByText("AirGuard Airlines · Privilege demo LAB")).toBeInTheDocument();
    expect(document.title).toBe("AirGuard Airlines · Privilege demo LAB");
  });
  it("the default Story is AirGuard Airlines, with no old brand, and generic stays selectable", () => {
    render(<PageStories page="console" defaultOpen />);
    const story = screen.getByTestId("story-S04");
    expect(story).toHaveTextContent("Story S04 · AirGuard Airlines");
    expect(story).toHaveTextContent(/at AirGuard Airlines/);
    expect(story).toHaveTextContent(/Flight Search, the Crew Desk and Payments/);
    expect(story.textContent).not.toMatch(/⟨missing|\{\{/);
    expect(story.textContent).not.toMatch(OLD_BRANDS);
    fireEvent.change(screen.getAllByLabelText("Vertical")[0], { target: { value: "generic" } });
    expect(screen.getByTestId("story-S04")).toHaveTextContent("Story S04 · Privilege demo LAB");
    expect(screen.getByTestId("story-S04")).toHaveTextContent(/at the company/);
  });
  it("a saved choice of banking still works", () => {
    localStorage.setItem("privdemo.story.prefs", JSON.stringify({ vertical: "banking", path: "happy" }));
    act(() => reloadStoryPrefs());
    render(<PageStories page="console" defaultOpen />);
    expect(screen.getByTestId("story-S04")).toHaveTextContent("Story S04 · Bank");
  });
});
