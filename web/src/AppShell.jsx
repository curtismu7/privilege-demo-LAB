// Pattern from id-jag-standalone web/src/AppShell.jsx: dark bar, page nav, the Mock/Live toggle, workspace, presenter and theme controls,
// the signed-in persona and group badges, and the Real-or-mock modal over the page.
import { useEffect, useState } from "react";
import { PERSONAS } from "./api";
import { useSession } from "./session";
import { usePack } from "./pack";
import { headerName, useCastName, useCustomer } from "./customer";
import { setPresenter, usePresenter } from "./presenter";
import ShelfLink from "./components/ShelfLink";
import VerifyMark from "./components/VerifyMark.jsx";
import WorkspaceField from "./components/WorkspaceField";
import TopMenu, { applyFontSize } from "./top-menu/TopMenu.jsx";
import ModeModal from "./mode-modal/ModeModal.jsx";
import TalkTrackDialog from "./talk-track/TalkTrackDialog";
import { pageTalkSteps } from "./story/StoryPanel";

// The Real-or-mock modal (shared mode-modal) replaces the simulation banner. This lab calls its real mode "Live": the header select maps live to real.
// Held (suppress) while the session loads, and given mode={null} when /api/auth/config has not answered or failed, so a live build never flashes MOCK
// and no "Got it" is spent on a mode the page does not know.
const MODE_LINES = {
  mock: "The sign-in, the access tokens (signed by an in-process mock issuer, not PingFederate) and every tool backend are made up here, and nothing leaves this machine. The one exception is the Privilege gateway card: when your gateway settings (PDG_GW_*) are set, it calls your configured gateway with an agent key on every page load and on its Run button.",
  real: "Live: Bearer access tokens, and sign-in when PF_AUTH_CLIENT_ID is set, are checked against the PingFederate you configured; only that server and your configured gateway (PDG_GW_*) are contacted. The Cedar decisions are this lab's own engine and tool backends are still mocks; whether your PingFederate puts groups and an object-valued act in access tokens is UNVERIFIED.",
};
const THEME_KEY = "privdemo.theme";
const THEMES = [["auto", "Auto"], ["light", "Light"], ["dark", "Dark"]];
export const PAGES = [
  ["/agent", "Agent"], ["/", "Sign in"], ["/policies", "AI Policies"], ["/console", "Tool console"], ["/approvals", "Approvals"],
  ["/trace", "Trace"], ["/learn", "Learn"], ["/diagram", "Diagram"],
];
const currentPage = () => {
  const p = window.location.pathname;
  // Every page except the sign-in fallback ("/") can be current: /agent is the landing view now.
  return PAGES.filter(([href]) => href !== "/").find(([href]) => p === href || p.startsWith(`${href}/`))?.[0] || "/";
};

function initialTheme() {
  try { const t = localStorage.getItem(THEME_KEY); if (t === "light" || t === "dark") return t; } catch { /* storage blocked */ }
  return "auto";
}

export default function AppShell({ children }) {
  const [theme, setTheme] = useState(initialTheme);
  const [modeNote, setModeNote] = useState("");
  const [fontStep, setFontStep] = useState(() => { try { return localStorage.getItem("pdemo.font") || "M"; } catch { return "M"; } });
  useEffect(() => { applyFontSize(fontStep); try { localStorage.setItem("pdemo.font", fontStep); } catch { /* blocked */ } }, [fontStep]);
  const { me, signOut, status, config, setMode } = useSession();
  const pack = usePack();
  const customer = useCustomer();
  const castName = useCastName();
  const presenter = usePresenter();
  const here = currentPage();
  // The picker only sets data-theme; the shared stylesheet does the rest ("auto" follows the system setting).
  useEffect(() => { if (theme === "auto") delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = theme; }, [theme]);
  const title = headerName(customer, pack.id);
  useEffect(() => { document.title = title; }, [title]);
  useEffect(() => {
    if (!presenter) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setPresenter(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [presenter]);
  const pickTheme = (next) => {
    try { if (next === "auto") localStorage.removeItem(THEME_KEY); else localStorage.setItem(THEME_KEY, next); } catch { /* not remembered */ }
    setTheme(next);
  };
  const name = me ? castName(me.persona, me.name ?? PERSONAS[me.persona]?.name ?? me.sub) : null;
  const [talkOpen, setTalkOpen] = useState(false);

  return (
    <div className="shell">
      <a className="skip" href="#main">Skip to content</a>
      <header className="shell-bar">
        <a className="shell-brand" href="/">
          <img src="/branding/ping-logo.png" alt="Ping Identity" />
          <span>{title}</span>
        </a>
        {!presenter && (
          <nav aria-label="Site" className="shell-nav">
            {PAGES.map(([href, label]) => <a key={href} href={href} aria-current={href === here ? "page" : undefined}>{label}</a>)}
          </nav>
        )}
        <div className="shell-tools">
          <TopMenu
            mode={{ value: config?.mode === "live" ? "real" : "mock", onChange: (m) => { const want = m === "real" ? "live" : "mock"; if (want === (config?.mode || "mock")) return; const r = setMode(want); if (r?.then) r.then((res) => { if (res && res.ok === false) setModeNote(res.data?.liveFix || "Live is not configured."); }); }, realAvailable: config ? config.mode === "live" || config.liveReady !== false : null, realHint: config?.liveFix || undefined }}
            theme={{ value: theme, onChange: pickTheme }}
            fontSize={{ value: fontStep, onChange: setFontStep }}
            present={{ active: !!presenter, onToggle: () => setPresenter(!presenter), label: "Presenter" }}
            talkTrack={{ active: talkOpen, onToggle: () => setTalkOpen((v) => !v) }}
            help={{ href: "https://github.com/curtismu7/privilege-demo-LAB#readme" }}
            version={config?.version || null}
          >
            <WorkspaceField />
            <ShelfLink />
            <VerifyMark id="privilege-demo" />
          </TopMenu>
          {status === "anon" && <a className="shell-signin" href="/">Sign in</a>}
        </div>
        {me && (
          <p className="shell-user" data-testid="shell-user">
            <span>Signed in as <strong>{name}</strong></span>
            {me.groups.map((g) => <span key={g} className="shell-badge">{g}</span>)}
            <button type="button" onClick={signOut}>Sign out</button>
          </p>
        )}
      </header>
      {modeNote && <p className="notice" role="alert">{modeNote}</p>}
      {pack.notice && <p className="banner" role="note" data-testid="pack-notice"><strong>{pack.id === "utility" ? "Demo pack" : "Pack"}:</strong> {pack.notice}</p>}
      <div id="main" tabIndex={-1}>{children}</div>
      <ModeModal mode={config ? (config.mode === "live" ? "real" : "mock") : null} lines={MODE_LINES} suppress={status === "loading"} storageKey="privdemo-mode" />
      <TalkTrackDialog
        isOpen={talkOpen}
        onClose={() => setTalkOpen(false)}
        title={`Talk track · ${here === "/" ? "Sign in" : PAGES.find(([href]) => href === here)?.[1] ?? here}`}
        talk={pageTalkSteps(here === "/" ? "signin" : here.replace(/^\//, ""))}
      />
    </div>
  );
}
