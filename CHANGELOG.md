# Changelog

## Unreleased

- Extra CA certificates (host proxy roots and **Settings → Environment → TLS certificates**) are now also installed into Firefox's enterprise policy (`/etc/firefox/policies/policies.json` `Certificates.Install`, split one certificate per file under `/etc/firefox/policies/certs/`) at both image build time and Sandbox start, so Desktop Firefox trusts them across profile resets, Stop → Resume, and rebuilds. ([ADR-0015](docs/adr/0015-host-extra-ca-certificates-copied-into-sandboxes.md))
- Markdown and Mermaid cards in the chat, and the document tab, have a copy button: a click copies the document as rich text and opens a menu with **Copy raw markdown**; a note confirms each copy for two seconds. **Open** and **Download** on the cards are icons.
- Files you attach to a prompt show in the sent message as the small chips of the composer (click one to preview it) instead of full-size embeds; attachment cards in the chat fold with the chevron in their header, and stay folded. ([ADR-0093](docs/adr/0093-document-reading-view-and-compact-chat-attachments.md))
- An Agent message opens alone in a new tab (the button next to **Copy**). The standalone view of documents and messages has reading controls at the left of its top bar: three column widths, text size −/+, and three Markdown styles (Compact, Medium, Expanded); the choice is remembered. ([ADR-0093](docs/adr/0093-document-reading-view-and-compact-chat-attachments.md))
- Clicking **Open** on a rendered Markdown (or Mermaid) card in chat now opens a standalone rendered Markdown view in a new browser tab (with **Reload**, **Raw**, and **Download** actions) instead of raw plain text.
- **Desktop** pane now has a **Fullscreen** / **Exit fullscreen** button in its toolbar to expand the sandbox desktop to fill the entire page (press F11 for OS fullscreen), and `x11vnc` now keeps XFIXES enabled (`-cursor most`) so noVNC renders the real remote cursor shape (custom webpage cursors, I-beam, hand pointer, etc.) instead of a static arrow. (Sandbox image change: rebuild/pull the image and Stop → Resume existing sessions for the cursor change.)
- Sidebar session rows no longer replace the status icon with a pin button on hover; pinning remains in the right-click context menu (and session header menu).
- Recover chat, repositories, and settings when a Sandbox container is missing: the error banner and header now offer **Rebuild container** (provisions a fresh container in place and re-clones configured repos) and **Fork to new machine…** (`fresh: true` / **Fresh Sandbox** fork point, which also works across Agents). On the first message after recovery, the fresh Agent receives the previous conversation as context so it can pick up where the old box left off. ([ADR-0092](docs/adr/0092-recover-chat-and-rebuild-missing-sandbox-containers.md))
- Forking a Session created on an older release into another Agent works: the fork takes this release's Agent when the Snapshot's image has the same Agent ABI (Ubuntu, Node, payload layout; 1.6.0–1.8.0 all do) instead of refusing every other release, and the refusal no longer suggests snapshotting again, which never helped. ([ADR-0088](docs/adr/0088-one-sandbox-image-per-provider.md))
- **↶ Revert to here** also works above the first message (*start of the conversation*): the new branch starts with an empty chat and an Agent that remembers nothing, in the same Sandbox.
- Claude Code no longer leaves a prompt stuck on *running* when it was sent while the Agent was handling a finished background command on its own: `claude-agent-acp` 0.102.0 (was 0.77.0). The Sandbox image changed: Stop → Resume; macOS bases show **Reprovision**, Windows bases pick it up on their next provisioning.
- Sandbox: Devin CLI 3000.14.30821. `npm run build:image` failed with `curl: (22) ... 403` because Devin took the 3000.10.27 installer down; macOS bases show **Reprovision**, Windows bases pick it up on their next provisioning.

## 1.8.0 — 2026-11-02

Install: `npx sessionboxer@1.8.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions.

- Connect Bitbucket accepts Bitbucket Cloud (bitbucket.org) with your Atlassian email and an API token; the PRs pane and follows stay Data Center-only. ([cee8730](https://github.com/talayolabs/sessionboxer/commit/cee8730))
- `bb auth login --with-token` typed in a terminal asks for the token instead of crashing with `EAGAIN`. ([c702dad](https://github.com/talayolabs/sessionboxer/commit/c702dad))

## 1.7.0 — 2026-11-02

Install: `npx sessionboxer@1.7.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions.

- `bb` in the box works with **Bitbucket Cloud** (bitbucket.org) as well as Data Center, `bb pr merge` included; log in from the Terminal. ([cc6774a](https://github.com/talayolabs/sessionboxer/commit/cc6774a))
- **Company Claude gateways with rotating tokens**: a credential command (apiKeyHelper), a login command and a per-Session gateway switch. ([65dda62](https://github.com/talayolabs/sessionboxer/commit/65dda62))
- **Copy session…**: copy or download the conversation as Markdown, JSON or JSONL. ([b48b2cc](https://github.com/talayolabs/sessionboxer/commit/b48b2cc))
- Mermaid diagrams render in the Code pane's Markdown preview. ([42fb791](https://github.com/talayolabs/sessionboxer/commit/42fb791))
- Select several PRs in a Session's PRs list and detach them at once. ([7f26625](https://github.com/talayolabs/sessionboxer/commit/7f26625))
- No size cap on prompt attachments. ([d21a4c5](https://github.com/talayolabs/sessionboxer/commit/d21a4c5))
- Fix: PR URLs the agent only read no longer attach to the Session. ([3a9b3d6](https://github.com/talayolabs/sessionboxer/commit/3a9b3d6))
- Fix: a chat path relative to a repository opens the file. ([58d210c](https://github.com/talayolabs/sessionboxer/commit/58d210c))
- Fix: the Code pane, Desktop or a file of a stopping Sandbox answer 409 instead of 500. ([cec9a08](https://github.com/talayolabs/sessionboxer/commit/cec9a08))

## 1.6.0 — 2026-10-05

Install: `npx sessionboxer@1.6.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions.

- Six more agents, each on its own login or API key: **Gemini CLI** ([867b15f](https://github.com/talayolabs/sessionboxer/commit/867b15f)), **GitHub Copilot CLI** ([c5a9aa7](https://github.com/talayolabs/sessionboxer/commit/c5a9aa7)), **Qwen Code** ([2f7b1ec](https://github.com/talayolabs/sessionboxer/commit/2f7b1ec)), **Kimi CLI** ([05b8e9f](https://github.com/talayolabs/sessionboxer/commit/05b8e9f)), **Mistral Vibe** ([3a94b06](https://github.com/talayolabs/sessionboxer/commit/3a94b06)) and **Grok Build** ([0ed4bc6](https://github.com/talayolabs/sessionboxer/commit/0ed4bc6)). Thirteen agents in total; Windows and macOS bases need reprovisioning to get them.
- One Sandbox image per agent: a Linux Session pulls `ghcr.io/talayolabs/sessionboxer-sandbox:1.6.0-<providerId>` (1.2–1.4 GB instead of 2.3 GB), lazily, the first time an agent needs it; plain `1.6.0` stays the all-agents image, `1.6.0-base` has none. ([b6c0c17](https://github.com/talayolabs/sessionboxer/commit/b6c0c17))
- A fork into another agent keeps the whole Snapshot: the agent is added to the fork from its own image. ([c695b51](https://github.com/talayolabs/sessionboxer/commit/c695b51))
- `npm run build:image -- --provider <id>|base|all` builds one variant locally; the release publishes all of them for amd64 and arm64. ([0e984c8](https://github.com/talayolabs/sessionboxer/commit/0e984c8))
- Automations react to **MCP Events**: a registry MCP server's event can start a prompt, a Session or a notification. ([f53afc8](https://github.com/talayolabs/sessionboxer/commit/f53afc8))
- Daemon errors carry a code and answer 409/400/404 instead of 502. ([fbd8c9b](https://github.com/talayolabs/sessionboxer/commit/fbd8c9b))
- Fix: the standing instructions reached first-prompt agents (Codex, Cursor, OpenCode, Devin, pi) only on paper. ([05b8e9f](https://github.com/talayolabs/sessionboxer/commit/05b8e9f))
- Fix: Mistral Vibe's echo of the prompt no longer doubles the user bubble. ([b67bf96](https://github.com/talayolabs/sessionboxer/commit/b67bf96))
- Fix: a credential arriving while the agent starts no longer races its environment. ([867b15f](https://github.com/talayolabs/sessionboxer/commit/867b15f))
- Fix: Automations' skipped runs do not count as runs; the page shows MCP subscription badges on first open. ([2bb42fd](https://github.com/talayolabs/sessionboxer/commit/2bb42fd))

Upgrading: existing Sessions and Snapshots keep their container and all-agents image; nothing is migrated or pruned. Details in the [guide](docs/GUIDE.md#sandbox-images).

## 1.5.0 — 2026-10-01

Install: `npx sessionboxer@1.5.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions.

- **HTML apps in the chat**: a self-contained `.html` file the agent writes runs inline as a sandboxed app, and in the new **App** pane. (ADR-0078) ([496ce31](https://github.com/talayolabs/sessionboxer/commit/496ce31))
- **MCP Apps**: tools that carry a view (MCP Apps, MCP-UI) render it under the tool call, through a per-server MCP tee in the Sandbox; verified against the official ext-apps examples. (ADR-0079) ([b3ca1b2](https://github.com/talayolabs/sessionboxer/commit/b3ca1b2))
- **pi** as a fifth agent, via `pi-acp`, on its `auth.json` or API keys. (ADR-0075) ([b59a3a5](https://github.com/talayolabs/sessionboxer/commit/b59a3a5))
- **OpenCode** as a sixth agent, via `opencode acp`, on its `auth.json` or an OpenCode Zen key. (ADR-0076) ([4a7e81b](https://github.com/talayolabs/sessionboxer/commit/4a7e81b))
- **fx** as a seventh agent, via `fx acp`, on an `fx login` file or an AI Gateway key; Linux and macOS only. (ADR-0077) ([5483b4b](https://github.com/talayolabs/sessionboxer/commit/5483b4b))
- **Utilities**: register the systems around your software once (observability, applications, per environment, credentials used by name and never seen by the agent), switch them on per Session; Procedures as skills. The Docker/Windows/macOS choice is now called the Machine. (ADR-0073) ([57ede89](https://github.com/talayolabs/sessionboxer/commit/57ede89))
- **Folders** in the sidebar: group Sessions, drag between folders, right-click menu with Pin, Move, Snapshots, Fork, Stop/Resume, Delete. (ADR-0074) ([a2557a2](https://github.com/talayolabs/sessionboxer/commit/a2557a2))
- **Pin a Session to the top** of the list. (ADR-0071) ([0bd1634](https://github.com/talayolabs/sessionboxer/commit/0bd1634))
- **Fork from "Now"**: no snapshot needed beforehand, also from the sidebar. ([019dba9](https://github.com/talayolabs/sessionboxer/commit/019dba9))
- **Automations** replace Scheduled tasks: a trigger, an action, limits and a run history at `#/automations`. (ADR-0063) ([1ef237b](https://github.com/talayolabs/sessionboxer/commit/1ef237b))
- **Pull requests page** (`#/prs`): follow a repository's open PRs, yours or the reviews asked of you, without a Session; automations react to their events. (ADR-0064) ([713d36c](https://github.com/talayolabs/sessionboxer/commit/713d36c))
- **Auto review** on a pull request trigger: a Session reviews the PR head and the Control Plane posts the review. (ADR-0065) ([4580917](https://github.com/talayolabs/sessionboxer/commit/4580917))
- **Auto QA** on a pull request trigger: the verdict, the cases and the video posted on the PR. (ADR-0066) ([bf1364b](https://github.com/talayolabs/sessionboxer/commit/bf1364b))
- Followed PRs: optional webhooks as poll-now hints, one checks poller per PR. (ADR-0067) ([b7fec7f](https://github.com/talayolabs/sessionboxer/commit/b7fec7f))
- Pull request triggers filter by author and by requested reviewer. ([ef31b77](https://github.com/talayolabs/sessionboxer/commit/ef31b77))
- Repositories are remembered and suggested in every repository input. (ADR-0068) ([da53ec4](https://github.com/talayolabs/sessionboxer/commit/da53ec4))
- A new Session or automation can start from a **snapshot**. (ADR-0069) ([0490893](https://github.com/talayolabs/sessionboxer/commit/0490893))
- **Camera** button in the composers: take a photo, record a video or the **screen**, attach it; `transcribe_media` MCP tool for video and audio attachments. ([b024152](https://github.com/talayolabs/sessionboxer/commit/b024152))
- **Draw**: a full-screen sketch sheet attached as PNG, also over an image attachment. ([1973339](https://github.com/talayolabs/sessionboxer/commit/1973339))
- Attachments show a thumbnail and open a preview; the formatting tools sit behind a **Style** toggle. ([4c1a5f8](https://github.com/talayolabs/sessionboxer/commit/4c1a5f8))
- Session header: repositories fold into one button, Terminal is a tab, Scheduled moved to the ⋯ menu; Session list marks regrouped. ([6926102](https://github.com/talayolabs/sessionboxer/commit/6926102))
- Recordings at 30 fps with hand-paced actions, their own drawn pointer and the Sessionboxer badge. (ADR-0070, ADR-0072) ([60decc8](https://github.com/talayolabs/sessionboxer/commit/60decc8))
- PRs pane redesigned for narrow panes and phones. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Tool telemetry distinguishes execution outcomes and evidence-based recovery. ([efdceba](https://github.com/talayolabs/sessionboxer/commit/efdceba))
- Fixes: the composer keeps its text after Enter; the New session draft survives navigating away; the Auto QA tab turns green while on; partial fx usage no longer crashes the turn stats; PR store UPDATE placeholders. ([9a7b3ee](https://github.com/talayolabs/sessionboxer/commit/9a7b3ee))

## 1.4.1 — 2026-09-25

Install: `npx sessionboxer@1.4.1 serve`, `brew install talayolabs/tap/sessionboxer`, the installers on the
release, `docker compose up`, or `curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox
image did not change.

- New defaults: verification off, automatic snapshots off, Agent tools on All Sessions; saved values are kept. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Advanced, Session and Global settings share one layout — Environment, Agent, MCP & connectors, Auto QA, Debug — with the explanations behind `?` popovers; the Verification pane is now Auto QA. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Attach files and dictate on the New session screen, sent with the first prompt. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- [MCP tools reference](https://sessionboxer.talayolabs.com/guide/mcp-tools/): every tool of the built-in `desktop` and `sessionboxer` servers. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))

## 1.4.0 — 2026-09-27

Install: `npx sessionboxer@1.4.0 serve`, `brew install talayolabs/tap/sessionboxer`, the installers on the
release, `docker compose up`, or `curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox
image changed: Stop → Resume existing sessions.

- The agent knows it runs inside Sessionboxer: a `sessionboxer` MCP in every box (`whoami`, `docs`, PRs, snapshot, queue, title, `verify`, `notify`, terminals, `ui_open`), `.sessionboxer/session.json`, a marker in the chat for every action; policy off / this Session / all Sessions in Settings → Agent tools. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Agents work across Sessions: list, create (you Allow or Deny in the chat), fork with their own handoff, message another Session (marked *from Session X* on both sides), wait, stop own children, schedules; children show *child of …* in the sidebar. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- The `sessionboxer` MCP in Windows and macOS Sessions too; the guide's *The agent and Sessionboxer itself* section (ADR-0062); Windows/macOS VMs no longer refuse to boot on a false low-RAM check. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Windows Sessions run the agent inside the VM: agent, MCP servers, git and the Terminal (PowerShell) are Windows-native, repositories in `C:\workspace`; reinstall the Windows base once. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- macOS Sessions run the agent inside the VM the same way (zsh Terminal, `/Users/agent/workspace`); an existing base is reprovisioned from Global settings → macOS VMs. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Environment per session: Docker · Linux, QEMU · Windows (a Windows VM next to the box, its desktop over RDP; Linux hosts with KVM, base installed once from Global settings). ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- QEMU · macOS as a third environment: a macOS VM (dockur/macos, OpenCore) next to the box, its desktop over VNC; Linux hosts with KVM and AVX2, Apple's licence terms apply. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- New session toolbar: Environment, Agent and Model dropdowns with logos; every native `<select>` replaced by the themed list; a *Runtime* item first in the set-up checklist. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- New session: picking an unconnected Agent opens Connect a Provider, picking an environment that is not installed opens its install dialog. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Sign in with Claude Code, Codex, Cursor or Devin from Settings in your own browser; a login already on the server's machine is copied with one click. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- One USB device of the host per Session (Connect USB device… menu; WSL2 via usbipd). ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Global settings as a split view with `#/settings/<section>` deep links and one Save. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- An in-repo design system: Radix Primitives for menus, dialogs and tooltips; `--vscode-*` aliases from the same palette as the VS Code theme. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Long conversations no longer lose messages on reload (the 5,000-event cap is gone); the Code pane keeps each Session's own tabs and layout. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- No more messages missing after the tab was in the background: a dead push socket is detected and the transcript refetched. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))

## 1.3.0 — 2026-09-25

Install: `npx sessionboxer@1.3.0 serve`, `brew install talayolabs/tap/sessionboxer`, the installers on the
release, `docker compose up`, or `curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`.

- New first screen: a prompt box with the Provider, repositories and Start under it; the four Provider logos above it until one is connected. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Connect a Provider from the app: per-Provider dialog with the install, log-in and paste steps for your OS (macOS, Windows, Linux). ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Session settings behind "Advanced…", sections on the left, controls on the right. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- "To set up" checklist in the sidebar: Provider and Git account, each a two-click wizard; Git offers GitHub or Bitbucket. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Settings → Git accounts: GitHub with a personal access token (direct create link, exact permissions) next to the CLI and OAuth App logins. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Login page: "Where do I find the token?" per install method, for `docker compose up -d` and friends. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Pull request rows open the PR detail; the GitHub link stays a separate button. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- `sessionboxer serve` without Docker: one readable message and exit instead of a stack trace; a banner with Retry when the Sandbox image cannot be pulled. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Install: Homebrew tap, `sessionboxer` on npm, the desktop app's Get Docker link per OS. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))

## 1.2.0 — 2026-09-25

Install: `npx sessionboxer@1.2.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions.

- Cursor as a fourth agent, on your Cursor subscription (`agent login` file or API key). ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))

## 1.1.0 — 2026-09-24

Install: `npx sessionboxer@1.1.0 serve`, the installers on the release, `docker compose up`, or
`curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The Sandbox image changed:
Stop → Resume existing sessions. Details in the [guide](docs/GUIDE.md) and the linked commits.

- Codex as a third agent, on your ChatGPT subscription. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Scheduled tasks: run a prompt on a cron schedule, into an existing session or a new one. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Color themes, eleven light and dark, shared with the VS Code in the box. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Verify each turn end to end, on by default, with a video; automatic snapshots off by default. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Verification pane: **Run now**. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- PR checks (GitHub Actions, statuses) watched, a failure announced once, fixed from the PR pane. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Bitbucket Data Center pull requests watched too, build statuses as checks. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- PR checks count only the newest run of each check; auto-merge says when it waits for an approval. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- A PR opens inside the PRs pane with a breadcrumb; comment HTML rendered, sanitised. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Fork: continue the conversation, start a new one, or hand off — to another agent or the same. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Usage limits: no-entry sign with a reset countdown, **Continue** / **Auto-continue**, three usage bars. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Chat folds the agent's messages of a turn behind one rule, with a count and the turn's duration. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- A time on every message, exact date on hover. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Tool-call screenshots stay inside the folded row, with a picture icon. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Composer: **Enqueue** replaces Save for later and the queue plays by itself. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Composer: one **Preview** switch, full-width context gauge, toolbar dividers, no typing lag. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Desktop MCP: the cursor glides to its target instead of jumping. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Session header: five tabs with icons and a ⋯ menu; provider logo; **Global settings** / **Session settings**. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Terminal pane: copy, paste and a right-click menu. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Inspect LLM on by default for Claude Code sessions. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Default agent instructions no longer ask for an end-to-end test (Verify each turn does that). ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Docker inside Sandboxes uses `192.168.240.0/20`, configurable. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Sandbox image layers ordered so a Sessionboxer change rebuilds in seconds. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))
- Fix: 1M Claude models were capped at a 200k window with Inspect LLM on. ([a86bb3d](https://github.com/talayolabs/sessionboxer/commit/a86bb3d))

## 1.0.0 — 2026-09-22

Install: `npx sessionboxer@1.0.0 serve`, the desktop installers below, `docker compose up` with
this release's `docker-compose.yml`, or `curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`.
Upgrading from 0.1.0: the Sandbox image changed (`ghcr.io/talayolabs/sessionboxer-sandbox:1.0.0`
is pulled on first use; `npm run build:image` for source installs).

- `sessionboxer service install|…`: run the Control Plane as a background service of your user account (launchd on macOS, systemd user unit on Linux), started at login.
- Desktop app, first cut: an Electron tray shell that runs the Control Plane and shows the web UI in a window; no Node install needed, Docker still is (ADR-0043). Installers for Linux, macOS and Windows are built by the release workflow and attached to each GitHub Release (unsigned for now).
- `better-sqlite3` 13: Node-API prebuilds, so one binary serves every Node ≥ 22 and Electron without a rebuild.
- Dictation: a 🎤 button in the prompt box records your voice and appends the transcript to the draft; whisper.cpp runs offline on your machine, model and language in Settings (ADR-0042).
- Draggable splitters between the session list, the chat and the right pane; hiding the session list no longer blanks the window.
- One GitHub account per repository (**Account** dropdown, `--as <login>`); clone, push and `gh` in that repository act as it. Needs an image rebuild (ADR-0041).
- Several repositories per session, each under `/workspace/<name>`; add and remove them live (ADR-0037).
- Auto-merge for attached pull requests: merged as soon as GitHub allows it, polled every 10 s (ADR-0040).
- Bitbucket (Data Center / Server) connector with the `bb` CLI in the Sandbox (ADR-0038).
- Control Plane: logging no longer loops on a closed stderr.

## 0.1.0 — 2026-09-20

First release. Sessionboxer runs coding agents (Claude Code, Devin) in one Docker Sandbox per
session, each with its own desktop, terminal, editor and browser, managed from a web UI that
also works on a phone.

Install: `npx sessionboxer@0.1.0 serve`, or `docker compose up` with the `docker-compose.yml`
from this release, or `curl -fsSL https://sessionboxer.talayolabs.com/install.sh | sh`. The
Sandbox image `ghcr.io/talayolabs/sessionboxer-sandbox:0.1.0` (linux/amd64, linux/arm64) is
pulled on first use.

### Sessions and Sandboxes
- One Docker Sandbox per session (Ubuntu 24.04 desktop: Xvfb, XFCE, Firefox, noVNC), agent runs
  inside it; workspaces from a git URL, a copied host folder, or empty; CPU/memory limits.
- Claude Code (subscription via OAuth token or API key/base URL) and Devin CLI, both over ACP;
  model and agent-option pickers; per-session instructions.
- Snapshots after each turn and on demand; fork a session from any snapshot; branches with
  revert/switch; stop/resume with the conversation replayed.
- Docker inside the Sandbox (Sysbox when available, privileged fallback, or off).
- Saved messages and a send queue; attachments (images, files) in prompts.

### Panes
- Chat with inline screenshots, tool calls, videos/images/PDFs the agent produced, clickable
  file paths that open in the Code pane.
- Desktop (noVNC), Terminal (xterm.js), Code (VS Code in the browser), Context (usage gauge,
  compactions, exact LLM requests/responses when inspection is on), PRs (comments and reviews
  of attached pull requests, with "address and reply" actions).
- Recordings with captions and narration from the agent's `start_recording`/`annotate_recording`.

### Integrations
- MCP server registry with per-session activation and secret injection; GitHub login (device
  flow or existing `gh`) forwarded into the Sandbox as `gh`/git credentials; git identity.
- Pull request polling and notifications.

### Remote access
- Access token + per-device cookies in front of everything; QR pairing for phones.
- Pair another device over: the local network, an embedded Cloudflare quick tunnel, the
  Sessionboxer tunnel (frp at tunnel-sessionboxer.talayolabs.com, stable subdomain, verified
  TLS), or your own server over SSH.
- Phone layout, installable PWA, Web Push for "turn ended" and PR feedback.
- Trusts this machine's CA certificates (Cloudflare WARP, corporate proxies) for its own
  downloads and inside Sandboxes.

### Distribution
- `sessionboxer` on npm (Control Plane, web UI and CLI in one package).
- `ghcr.io/talayolabs/sessionboxer` (Control Plane) and `ghcr.io/talayolabs/sessionboxer-sandbox`
  images for linux/amd64 and linux/arm64; `docker-compose.yml`.
- `npm run build:image` still builds the Sandbox image locally for development.
