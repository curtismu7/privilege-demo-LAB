# Privilege demo LAB

A standalone demo of a Privilege-style policy enforcement point (PEP): an AI agent's MCP tool calls are checked against [Cedar](https://www.cedarpolicy.com/) policies, and each one is allowed, denied, or held for a person to approve.

Tier: Demo
Repo: https://github.com/curtismu7/privilege-demo-LAB
Catalog: D1 "PingOne Privilege (AI gateway)", with Cedar as its AI Policies engine.

The default story is **PingAir Airlines**, a fictional airline (the `airlines` vertical; `generic`, `banking` and the utility pack stay selectable). Personas: Mark (traveler), Mary (analyst), Priya (approver, travel-agents lead), Dana (admin). Groups: `analysts`, `finance`, `travel-agents`, `admins`. Tools: `search_flights`, `create_ticket`, `pay_invoice`, `book_fare`. The people and groups are invented for the demo. Rename them with `customer.config.json` (see below).

## What is simulated

- **Mock mode** (the default): everything runs in the app, offline. The sign-in is a persona picker with no password; the access tokens are signed by an in-process **mock issuer** (not PingFederate) and are shown whole and labelled mock; every tool backend returns made-up results. A network guard opens no socket, so nothing leaves the machine, except the Privilege gateway card, which calls your configured gateway (`PDG_GW_*`) on every page load and on its Run button when those settings are set (see [security notes](docs/security.md)). The Cedar decisions, the approvals and the trace are real.
- **Live mode** (owner-run): `Authorization: Bearer` access tokens are verified against the JWKS of the PingFederate you name (`PF_URL`, `PF_AUDIENCE`), and only that origin is contacted (https, no redirects, time cap). Tool backends are still mocks. Not verified against a real PingFederate: whether it puts a `groups` array and an object-valued `act` in access tokens. That is UNVERIFIED and has to be confirmed there; a token with no `groups` claim is refused.
- A MOCK or REAL modal opens the page and says which mode is on (again when you switch; Live is shown as REAL). A vertical pack (`PACK=utility`) adds a standing notice that its groups are invented and its backends are mocks.

## Run from a clone

Prerequisites: Node 26 or newer, git. Docker only for the Docker form.

```sh
git clone https://github.com/curtismu7/privilege-demo-LAB.git
cd privilege-demo-LAB
npm install
npm run build
npm start
```

Open http://127.0.0.1:4510. With no settings at all it starts in mock mode and everything works: pick a persona, then use **Tool console**, **AI Policies**, **Approvals**, **Trace**, **Learn** and **Diagram**. Dana (admin) is hidden until you create the switch file: `touch .data/ALLOW_ADMIN_PERSONA`.

`npm start` allows the mock sign-in (`ALLOW_MOCK_SIGNIN=1`) because it listens on 127.0.0.1 only. The talk track for a live presentation is [docs/talk-track.md](docs/talk-track.md). Dev with hot reload: `npm run dev` runs the API on `PORT` and Vite on `VITE_PORT` (default 4761, `/api` is proxied); open the Vite port.

## Settings file

The app reads one settings file, `~/Development/.env` (keep it mode 600), or the file named by `STANDALONE_ENV`. Real environment variables win over it. Only the keys below are read; any other line is dropped unread, and an admin or worker credential in the file is ignored and named in a warning. **Mock mode needs none of them.**

| Key | What it does |
| --- | --- |
| `PRIVILEGE_DEMO_MODE` | `mock` (default) or `live`. As an environment variable it is `DEMO_MODE`. The header toggle changes it at run time. Optional. |
| `PF_URL` | Live mode: base URL of your PingFederate (https; http only for loopback). |
| `PF_AUDIENCE` | Live mode: the audience your PingFederate puts in access tokens for this app. |
| `PF_ISSUER`, `PF_JWKS_URL`, `PF_HTTP_HOSTS`, `CLOCK_SKEW_SEC` | Optional live-mode details (issuer defaults to `PF_URL`, JWKS to `PF_URL/pf/JWKS`, skew is capped at 60 s). |
| `PACK` | `generic` (default) or `utility` (a utility-style vertical with invented groups and mock backends). Optional. |
| `DATA_DIR`, `APPROVAL_TTL_MS`, `SESSION_SECRET`, `SESSION_TTL_MS` | Optional: where policies and the audit log live, how long a held call waits, the cookie signing secret. |

Not in the shared file, set in the environment: `PORT`, `HOST`, `ALLOW_MOCK_SIGNIN`, `LAB_PUBLISH`, `LAB_ALLOWED_HOSTS` (extra host names the app answers to), `CUSTOMER_CONFIG`. See [.env.example](.env.example).

**customer.config.json** (optional, gitignored; start from `customer.config.example.json`) sets a name, a tagline, the default vertical (`airlines`, PingAir Airlines, unless the file says otherwise), and renames the people (`cast`) and nouns (`vocabulary`). The story text keeps its `{{cast}}` tokens, so it changes with the file. A customer-set name or `vocabulary.org` still wins over the shared default, including a colleague's old-brand customization; remove that override to pick up the shared rename. No real customer name belongs in the repo.

## Ports, and what to do if the port is taken

Ports: privilege-demo-LAB listens on 4510 (set with PORT, default 4510).
Port range for this app: 4510 (the app) and 4760-4769 (the Vite dev server, VITE_PORT default 4761, and the tests).

If the port is taken:
1. Find what is using it:
   lsof -iTCP:4510 -sTCP:LISTEN -n -P
2. If it is an old copy of this app, stop that process: kill <PID>.
3. If it is something else, stop it, or start this app on another port:
   PORT=4762 npm start
4. Do not use 8080, 5173, 3000, 4000, 4400, 4600-4601, 18080, 19080 or 19090.
   Those are taken by other demos or other tools.

Docker host port: `HOST_PORT` (default 4510), always published on 127.0.0.1.

## Mock and live modes

The **Mock / Live** toggle is in the header on every page, presenter mode included, and shows the current mode. The modal that opens the page shows the same mode.

- Switching to Live needs `PF_URL` and `PF_AUDIENCE`; without them the toggle says so and stays on Mock. In Live mode there is no persona picker: callers send `Authorization: Bearer <access token>` to `POST /mcp` or the `/api` routes.
- In Mock mode the Tool console has **Get a mock token**: a token for the signed-in person (optionally with `act` set to the agent), signed by the mock issuer, to try `POST /mcp` from a terminal. `/mcp` accepts only mock tokens in Mock mode and only PingFederate tokens in Live mode.
- Mock sign-in (rule 11) needs `ALLOW_MOCK_SIGNIN=1`, a loopback bind (or `LAB_PUBLISH=loopback`, which the Docker form sets because its port is published on 127.0.0.1 only), no proxy headers (except behind the lab-proxy, where the Host is a `LAB_ALLOWED_HOSTS` name), and a loopback or `LAB_ALLOWED_HOSTS` Host. `NODE_ENV=production` is not a guard: the Docker image sets it.
- `GET /api/health` reports `runtime: offline` in Mock mode and `live` in Live mode.

Workspaces (rule 13): the header names the current workspace (default `default`). Each workspace has its own policies, approvals, drift state, trace, audit log and sign-in; the API takes it as the `X-Workspace` header. Reset clears only the current workspace.

**Presenter mode** (the Presenter button, or `?presenter=1`; Esc leaves): the nav steps back, the text grows, the talk track opens on each page, and the mode toggle stays.

## Health, doctor and reset

```sh
npm run doctor            # one line per check; exit 1 on failure
npm run reset [workspace] # clears one workspace on the running app; sign-ins and settings stay
```

- `GET /api/health` returns `demo-health/1` (public, GET only, no detail): `state` (`ready`, `needs-setup`, `broken`), `runtime` (`offline` or `live`) and the demo id, name and version.
- `npm run doctor` checks Node 26, the shared settings file, the configuration, that Cedar loads and every shipped policy validates, the network guard's self-test with zero outbound attempts in mock mode, the health route, a real allow and a real deny, the port, the diagrams, the `{{cast}}` story tokens and the content pack. With `DEMO_MODE=live` it also checks the PingFederate JWKS through the same guard.
- `npm run reset [workspace]` (default workspace `default`, or set `WORKSPACE`) restores that workspace's shipped policies and clears its approvals, tool drift and trace. The same reset is `POST /api/workspaces/<id>/reset` from this machine, and `POST /api/reset` for the admin in the page.
- `scripts/pingfederate-setup.sh` is the family's installer for a local PingFederate (owner-run, needs a licence file the owner hands out; nothing licensed is in this repo).

## Docker (optional)

```sh
docker compose up --build -d      # mock mode, nothing to set up
```

Open http://127.0.0.1:4510. The port is published on 127.0.0.1 only (a test pins that), the container runs as a non-root user with a read-only filesystem, and policies live in a named volume.

For live mode set `PF_URL`, `PF_AUDIENCE` and `DEMO_MODE=live` in your shell or a local `.env` next to `docker-compose.yml`. To exercise the live path with no PingFederate, add the local stub issuer (not PingFederate; it mints test tokens and publishes no port):

```sh
PF_URL=http://stub-issuer:9031 PF_HTTP_HOSTS=stub-issuer PF_AUDIENCE=privilege-demo docker compose --profile stub up --build -d
TOKEN=$(docker compose --profile stub exec -T stub-issuer node stub-issuer/mint.mjs priya)
BASE_URL=http://127.0.0.1:4510 npm run smoke     # checks live mode by content
```

To point it at a real PingFederate, put its base URL in `PF_URL` (https) and the audience it issues in `PF_AUDIENCE`; tokens must be RS256 or ES256 and carry `sub`, `groups` (array) and `client_id`; `scope` and an object-valued `act` are optional. `GET /api/preflight` lists what is missing.

## Understanding a decision

Every tool call, held call and "Test a request" answer comes with a plain-English card, so nobody has to read Cedar.

- **The card** (Tool console, Test a request, Approvals, and "Why this decision" on the Trace page): *Who asked* (the person from the token, their groups, the agent acting for them), *What was asked* (tool, app, the amount, attended or unattended), *Why* (one sentence naming the deciding rule and what it requires), *What would change the answer* (only when it can be worked out; each line is checked by running the request again with that one change), *Approval* (who must approve, and where), and *Rules checked*: every active rule marked *Allowed it*, *Blocked it*, *Held it for approval*, *Did not apply* (with the real reason) or *Not about this tool*. The raw facts are under *Technical details*.
- **The rules**: on **AI Policies** each rule says what it does, who it covers, which tools, its conditions, whether it allows, blocks or holds, and how rules combine (a block rule always beats an allow rule; if nothing allows a call it is denied). Examples are computed by asking the real rules; they are not typed. A rule the page cannot put into words says "Explained from its text". While an admin edits, the meaning of the unsaved text is previewed.
- **Try this**: on the Tool console, buttons fill in the form (they never call) for the cases the shipped rules are built around, with what to expect next to each. Every expectation is tested against the real outcome. The expectations are written for the mock people, so the card is shown in Mock mode only; a button written for someone else is dimmed and disabled, and says whose result it shows.
- **API**: `explanation` on `POST /api/tools/call` (also `?envelope=1`), approvals (`explanation`, `outcome.explanation`), `GET /api/trace` (`explanations`, keyed by span id), `POST /api/decide-test` with `"explain": true`; `meaning` on `GET /api/policies` rows; `POST /api/policies/explain {id, text}`. `/mcp` errors keep exactly `decision, reason, rule, rules`; read the explanation through the Trace API using the returned `traceparent`.
- The explanation is checked against Cedar's own answer. If the two ever disagree it drops its per-rule reasons and says "Per-rule detail could not be checked for this request"; it never changes a decision.

## Run observability (rule 27)

Under the Tool console result, and under the Privilege gateway card, the shared panel "What each layer logged for this run" shows one run in time order across six layers: Person, Agent, Authorize, Privilege, Agent gateway and Resource server. It is an excerpt: ids, tokens and addresses are masked. A run is one tool call, from its sign-in check to its final verdict. A held call keeps its run open until the approver answers or the request expires (the console re-reads it every few seconds meanwhile); the newest 20 finished runs of a workspace are kept, and an open run is never evicted. `GET /api/run-observability[?runId=]` answers for signed-in people (per workspace, `X-Workspace`); a run comes back only in the mode it was made in, so a Mock run never appears as a Live record. Who may read a held run follows `/api/approvals`: the person who asked, a named approver, an approver who answered and an admin read it whole; anyone else who asks for it by run id gets the same rows (layers, outcomes, times) with the people left out ("another person", "an agent", "an approver"). Without a run id the newest run is the newest one the viewer took part in (an admin gets the newest of all), so nobody is handed another person's run by default. A run that was never held is as open as `/api/trace`, which names the subject to everyone signed in. The files are vendored byte for byte from AI-DEMO-Standalone `shared/run-observability` (pinned by `web/src/run-observability/run-observability.sha256`; never edit them).

| What ran | What the panel shows |
| --- | --- |
| Mock tool call | Rows tagged `simulated`: the lab's mock computed each one. Person (the persona picker, the mock Bearer check or a live sign-in cookie: information, because checking who the call is for is authentication, not a policy decision), Agent (the `act` claim, or the console's agent box), Privilege (this lab's own Cedar PEP), Resource server (the mock tool ran). **Authorize** is not logged: this lab does not call PingOne Authorize, its policy engine is Cedar inside the lab. **Agent gateway** is not logged: there is no separate gateway, the lab's own PEP (shown under Privilege) takes its place. The Privilege lane holds that lab-owned PEP, a Privilege-style simulation, not Privilege itself, and the page says so under the panel. |
| Live tool call | A real record with every layer `not logged` and the reason. The lab verifies the token itself against your PingFederate and decides with its own Cedar PEP: neither is a log line or a reply from a product, so no row claims to be one. `act` and `groups` in a real PingFederate token are UNVERIFIED and are not shown as facts. The decision is on the Tool console result and the Trace page. |
| Privilege gateway check (Real) | One `response` row per reply the lab received from the door: 401 and 403 are refused, a usable 200 is allowed, a 200 carrying a JSON-RPC error or `isError` is refused, an unparsed body or any other status is information. Where the lab reads a status (403 as "the grant refused it") the row says it is the lab's reading (the shared "inferred" mark), never the gateway's words. A call that got no reply has no row: the panel says why. The record comes back with the check's own answer (no second gateway call). |

What counts as a decision: only a policy point's. A Cedar allow is `allowed`; a Cedar deny, an unknown tool and bad arguments are `refused`; a hold is information until an approver answers (the approver's answer is the decision: `allowed` or `refused`); the lab's own stops, the engine failing closed and the approval timeout, are `blocked`. A sign-in or credential check, the agent reading and the mock tool run are information, never counted as passed.

**Where this lab's run leaves logs.** The container's stdout gets one line per decision the lab makes (a collector would ship it): `<iso> privilege-demo-lab decision layer=<layer> step=<step> actor=<who> agent=<agent|-> act-source=<lab|credential|-> tool=<tool|-> result=<passed|stopped|unclear|no-reply> mode=<mock|live|real> cause=<code|-> count=<n> run=<id|->`. `act-source` says who added the agent: `lab` (the console's agent box) or `credential` (the credential or session carried `act`). `cause` is a fixed code for a refused sign-in (`no-credential`, `not-configured`, `out-of-time`, `not-for-us`, `unreadable`, `bad-signature`, `missing-claims`, `pf-unreachable`, `inactive`, `other`), and a burst of one cause inside ten seconds is one line (`count=1`) followed by one line with the number that were not written. Values are sanitised and masked, and the line carries no token or password. Run ids are unique per workspace by a counter, across workspaces by the workspace id, and across restarts by random bits (probabilistic). `audit.jsonl` in the data volume (one folder per workspace) has the lab's older audit row for each call and approval. Time on a row and on its line is when the lab recorded the decision: a held call's answer when the approver answers, an expiry when the lab next looks at the queue, a gateway reply when it came back.

**Where the logs can stream (a SIEM).**

| Product | Lives in | Streams to |
| --- | --- | --- |
| This lab | the container's stdout and `audit.jsonl` | nowhere today: the family log collector's source list does not include this container. If it did, the SIEM `@timestamp` would be Docker's wall-clock time per line |
| PingFederate | container stdout: only `server.log` and `init.log` reach stdout today (the collector handles `audit.log`, but nothing sends it there) | the collector to `ping-logs-pingfederate`, then a SIEM; `audit.log` is not shipped |
| Privilege agent gateway (local) | `cyonproxy.log` in its log volume | the collector's file source to `ping-logs-privilege-gateway` |
| Privilege hosted gateway and console | the SIEM index `ping-siem-events-v2`, the console Activity Logs | the Privilege SIEM export |

**Not logged today.** PingOne Authorize has no container log (and this lab does not call it); PingFederate `audit.log` is not shipped; the line shape of a gateway refusal or block is unconfirmed in any gateway log; the PingOne audit reader does not exist. This lab reads no log of any product, so nothing in the panel is ever tagged `logged`. There is no reader setting: no `RUN_OBS_*` variable exists here, and the compose file mounts no Docker socket.

## Tests

```sh
npm test      # server (vitest: Cedar behind a no-network guard, then the app), then web (vitest, jsdom)
```

On Node 26: server 639 passed, 0 failed (36 files); web 338 passed, 0 failed (30 files). `npm run doctor` is all ok.
Browser stories: `npm run build && npm run e2e` (S04, S01, S23, S05, and a check that the browser console has no errors) and `npm run e2e:utility` (the utility pack, light and dark at desktop and 375 px) drive the real UI in Chromium (`npx playwright install chromium`); `npm run check:diagrams` runs the family's label-overlap detector on every diagram at three widths. They are not part of `npm test`.

## Troubleshooting

1. **The toggle will not switch to Live.** It names the missing settings: add `PF_URL` and `PF_AUDIENCE` to `~/Development/.env` and restart. In Docker the container only sees that file through the overlay: `docker compose -f docker-compose.yml -f docker-compose.shared-env.yml up --build -d` (the file is mounted read-only; the app keeps only the keys it allows). A PingFederate on your own machine is not reachable from the container at `127.0.0.1`, and a PingFederate with an expired or self-signed certificate fails the TLS check by design.
2. **"Mock sign-in is off" on the first page.** Start with `npm start` (it allows mock sign-in on 127.0.0.1), or set `ALLOW_MOCK_SIGNIN=1`. It is refused behind a proxy, on a non-loopback bind, and in Live mode.
3. **403 `host_not_allowed`.** The page was reached by a name that is not loopback. Use http://127.0.0.1:4510, or add the name to `LAB_ALLOWED_HOSTS`.
4. **Port in use.** See Ports above.
5. **Every call is denied.** A policy file under `DATA_DIR/policies/active` does not compile. `GET /api/preflight` names it; fix it, or press Reset demo as Dana, or run `npm run reset`.

## Not verified / known limits

- Whether a real PingFederate puts `groups` and an object-valued `act` in access tokens: UNVERIFIED. This app has only been run against the local stub and the in-process mock.
- One process. Approvals, sessions and the trace buffer are in memory and lost on restart; policies and `audit.jsonl` are files under `DATA_DIR` (one folder per workspace). Not for hosted use.
- No demo persona is in `finance`, so `pay_invoice` is reachable only with a token that has that group (`stub-issuer/mint.mjs --groups finance`), or through Test a request.

## What is here

- `server/`: Express (ESM). `src/app.js` exports `createApp()`; `src/cedar/` is the decision module; `src/packs/` the vertical packs.
- `web/`: React + Vite; the page is picked by path in `src/main.jsx` (no router). Diagrams are diagram-studio/1 data in `src/diagrams/`.
- `stub-issuer/`: the local demonstration issuer and its `mint.mjs` CLI (live-mode testing only).
- `scripts/`: `doctor.mjs`, `reset.mjs`, `start.mjs`, `smoke.mjs`, `e2e.mjs`, `pingfederate-setup.sh`, `check-ui-standard.sh`.
- Docs: [talk track](docs/talk-track.md), [architecture and claim mapping](docs/architecture.md), [group-to-tool mapping](docs/group-to-tool-mapping.md), [how to add a policy](docs/add-a-policy.md), [security notes](docs/security.md), [gateway front-door OIDC (pingone.env)](docs/pingone-env-config.md), [utility pack](docs/utility-pack.md), [CHANGELOG](CHANGELOG.md). `content-pack.json` is the Learning Hub pack; `docs/shelf-entry.json` is the shelf entry.

## Ownership

Owner: the Ping demo family owner. Licence: private and unlicensed, for internal Ping demo use (see LICENSE); Cedar and `@cedar-policy/cedar-wasm` are Apache-2.0. Report problems on the repository's issues, or to the owner.

---

## If the Privilege desktop agent shows "unregistered"

The PingOne Privilege **desktop app** (the one serving the local console at
`https://local.procyon.ai:8643`) stays registered with the Ping cloud through a background
agent (`ping-helper`). When that agent's device record is deleted or unapproved on the cloud
side, every Privilege app on this machine loses Real mode: the local console stops serving,
connections time out, and the desktop app shows the agent as **unregistered**.

### How to tell this is what happened

1. **The desktop app says the agent is unregistered** (banner or the agent status panel), or its
   diagnostics print `✖ Found N errors` with `Device … not found`.
2. **The local console is down with it**: `https://local.procyon.ai:8643` does not answer
   (connection refused / timeout) even though the PingOne Privilege app is running.
3. **The agent log loops on one error.** Check `/Library/Logs/Procyon/procyon-agent.log`:

   ```
   Error getting the device: HTTP error: 500 Internal Server Error
   Body: { "error": "Device <base64-id> not found", "code": 2, ... }
   ```

   repeated every ~2 seconds. That single line is the tell: the agent is asking the cloud
   about a device record the cloud no longer has. (A one-off is harmless — it is the endless
   repetition that means unregistered.)

### Why it happens

- The cloud side **deletes or disables the device record** (an admin action in the console, a
  tenant sync, or a guard tripping after network churn). The agent cannot re-create it by
  itself: it re-registers only on an enable/disable cycle, and re-registration **waits for a
  human to approve the new device** in the console.
- Network/VPN blips to `privilege.pingone.com` (`lookup … no such host` in the same log) force
  re-registrations and can churn the device identity, making the window for this bigger.

### How to fix it

1. Open the **PingOne Privilege** desktop app and make sure it is running.
2. Sign in to the **cloud console**: `https://console.pingone.com/?env=<your-privilege-env-id>`
   → launch **PingOne Privilege** → open the **Devices** page.
3. Find this machine's device (`DeviceName: mac-…`, type MAC). It is either:
   - **pending approval** — click **Approve** (the agent's certificate request is waiting;
     this is the usual state after a delete), or
   - **missing entirely** — in the desktop app toggle the agent **off and on** (or quit and
     reopen the app) so it mints a fresh certificate request, then approve it in the console.
4. The agent picks up the approval within seconds (watch
   `/Library/Logs/Procyon/procyon-agent.log` for `Device registered with controller`), and the
   local console at `local.procyon.ai:8643` starts serving again. Real mode in this app works
   immediately after — no restart of the app needed.

### If it comes back

The device being deleted repeatedly is a **console-side action** (admin, sync sweep, or a
server-side guard after repeated network drops). Note the times from
`grep "Delete request recieved" /Library/Logs/Procyon/procyon-agent*.log` and raise it with
 whoever administers the Privilege tenant — re-approving treats the symptom; the deletes have
 to stop for it to stay fixed.

---

## Real mode: through the PingOne Privilege gateway

Real mode here is one live call through the SE PingOne Privilege gateway
(`https://mcpgw.ai-demo.ping-devops.com`) with an agent access key from the shared settings
file (`~/Development/.env`, or the file `STANDALONE_ENV` names).

**Privilege objects this lab uses:**

| Object | Value |
|---|---|
| Gateway | `mcpgw.ai-demo.ping-devops.com` (cluster `ai-demo-cmuir`) |
| Door (Agentic App) | `lab-agg-limited` — client path `/lab-agg-limited/mcp` |
| Caller | agent access key `PDG_GW_KEY_LAB_AGENT` (write-only, never shown) |
| Backend | `lab-agg-full` = the gateway's MCP aggregate over `opensearch` (9 tools) + `banking-mcp` (33 tools); `lab-agg-limited` = the same members with a tool filter |

**What runs in Real:** the **Privilege gateway check** (`POST /api/gateway-check`, card on the
page) — one live `tools/list` through the door with the key, then one `tools/call` probe of a
tool no policy grants, so you see the gateway's own refusal shape. The gateway's words come
back unaltered (keys scrubbed). Settings keys: `PDG_GW_URL`, `PDG_GW_APPS`,
`PDG_GW_KEY_<NAME>` (optional `PDG_GW_VERSION`).

**What Privilege did (Rule 25).** Both paths show the exact request, the exact response and the decisions in between, in the shared
`GatewayTrace` panel. The Tool console shows it under each call: the lab's own simulated gateway (the Cedar PEP) computed every decision,
so each is marked *checked*. The Privilege gateway card shows it for the live check: a real gateway reports no per-check detail, so
those decisions are marked *inferred* (read from the outcome) or *observed* (read from the reply), never *checked*. No key, token or cookie appears in either.
