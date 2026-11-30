# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is **Orby Realtime**, a Next.js 15 voice agent application built on the OpenAI Realtime API and OpenAI Agents SDK. The app demonstrates advanced voice agent patterns with Google Workspace integration via MCP (Model Context Protocol) and includes authentication via NextAuth with Google OAuth.

## Development Commands

```bash
# Install dependencies
npm i

# Run development server
npm run dev

# Build for production
npm run build

# Start production server
npm run start

# Checks (see "Checks before shipping" below)
npm run check        # type-check + lint + unit tests (~fast)
npm run test:e2e     # production build + browser smoke tests (needs .env + DB)
npm run verify       # both

# Database operations (Prisma)
npx prisma generate          # Generate Prisma client after schema changes
npx prisma db push           # Push schema changes to database
npx prisma studio            # Open Prisma Studio GUI
```

## Checks before shipping

`main` auto-deploys to production on Railway. Nothing reaches it unchecked:

- **`npm run check`** — `tsc`, ESLint, and Vitest unit tests (`src/**/*.test.ts`). Unit tests cover the pure,
  safety-critical logic: send/delete approval gating, spoken-confirmation matching, trust-ladder stages.
- **`npm run test:e2e`** — builds into `.next-e2e` (never touches dev's `.next`), serves on :3100, and runs
  `e2e/smoke.spec.ts` in headless Chrome as a seeded test user (`smoke-test@orby.invalid`, cookie minted in
  `e2e/global-setup.ts`). Checks: no render crash, orb animates, orb stays inside its row at 1280×540 / 430×932 /
  1440×700, settings menu items are on top and clickable, tools + Google connect panels open.
- **Git hook** (`.githooks/pre-push`, installed by `npm install`): every push runs `check`; a push to `main`
  also runs `test:e2e`. Bypass only in an emergency with `--no-verify`.
- **CI** (`.github/workflows/ci.yml`): runs everything on every push/PR against a throwaway Postgres. Enable
  Railway's "Wait for CI" so a red run blocks the deploy.

When you fix a bug that a user could see, add a smoke or unit test that would have caught it. Keep commits to
one topic — a commit titled "orb timing" that also rewrites the header is how the settings menu broke unnoticed.

## Environment Setup

Required environment variables in `.env`:
- `OPENAI_API_KEY` - OpenAI API key for Realtime API access
- `DATABASE_URL` - PostgreSQL connection string
- `NEXTAUTH_URL` - Base URL (http://localhost:3000 for dev)
- `NEXTAUTH_SECRET` - Secret for NextAuth session encryption
- `GOOGLE_CLIENT_ID_LOGIN` - Google OAuth client ID for user authentication
- `GOOGLE_CLIENT_SECRET_LOGIN` - Google OAuth client secret for user authentication

**Note:** Separate Google OAuth clients are used for login vs MCP integration. The `_LOGIN` suffix credentials are for user authentication only.

## Architecture

### Authentication Flow (NextAuth + Prisma)

- **Strategy**: JWT-based sessions with Prisma adapter for user/account persistence
- **Location**: `src/app/lib/auth.ts` configures NextAuth with Google provider
- **Critical**: When using `strategy: 'jwt'` with `PrismaAdapter`, you must implement both `jwt` and `session` callbacks to properly populate the JWT token with user data during OAuth sign-in
- **Provider**: `src/app/components/AuthSessionProvider.tsx` wraps the app with NextAuth's SessionProvider
- **Database**: User, Account, Session, VerificationToken, and WorkspaceCredential models in `prisma/schema.prisma`

### Realtime Voice Agent Architecture

The app uses the **OpenAI Agents SDK** (`@openai/agents`) to manage voice agents. There are two primary agentic patterns:

#### 1. Chat-Supervisor Pattern
Located in `src/app/agentConfigs/chatSupervisor/`

- A realtime chat agent (`gpt-4o-realtime-mini`) handles basic conversation and info collection
- A text-based supervisor agent (`gpt-4.1`) handles complex reasoning and tool calls
- The chat agent defers to the supervisor when it needs higher intelligence
- See README.md for detailed flow diagrams and implementation guide

#### 2. Sequential Handoff Pattern
Demonstrated in `src/app/agentConfigs/customerServiceRetail/` and `src/app/agentConfigs/simpleHandoff.ts`

- Specialized agents handle specific user intents (authentication, returns, sales, etc.)
- Agents transfer users between each other via tool calls
- Each agent has its own instructions, tools, and allowed handoffs
- Inspired by OpenAI Swarm architecture

### Agent Configuration System

**Registry**: `src/app/agentConfigs/index.ts` exports all available agent scenarios:
- `simpleHandoff` - Basic two-agent handoff demo
- `customerServiceRetail` - Complex multi-agent customer service flow
- `chatSupervisor` - Chat-supervisor hybrid pattern
- `personalAssistant` - Personal assistant with MCP integration (default for Orby)

**Note**: `emailAgent` (`src/app/agentConfigs/emailAgent/`) is *not* in this registry — it's Orby's actual production path, not a demo scenario. See "Hands-Free Email Feature" below.

Each agent config exports an array of `RealtimeAgent` objects with:
- `name` - Unique identifier
- `handoffDescription` - Context for agent transfer tool
- `instructions` - Prompt/behavior definition
- `tools` - Available function calls
- `handoffs` - Array of agents this agent can transfer to

### Realtime Session Management

**Hook**: `src/app/hooks/useRealtimeSession.ts` manages WebRTC connection to OpenAI Realtime API

Key responsibilities:
- Establishing WebRTC connection with ephemeral keys from `/api/session`
- Managing MCP tool call approval and execution
- Handling agent handoffs
- Audio stream management
- Event logging for debugging

**Session Flow**:
1. Client calls `/api/session` (requires authentication) with MCP server configs
2. Server creates ephemeral session token from OpenAI with MCP tools attached
3. Client establishes WebRTC connection using ephemeral key
4. Audio streams bidirectionally; agent responses trigger via server VAD
5. MCP tool calls are intercepted, approved, and results returned to conversation

**Approval gating**: `require_approval` is `'never'` by default (auto-execute, matching the original behavior) unless the client explicitly requests approval for specific tools. `computeRequireApproval` (`orb-showcase/lib/mcpServers.ts`) does this for Gmail send/delete — see "Hands-Free Email Feature" below for why and how the approval is actually decided (not auto-approved).

### MCP (Model Context Protocol) Integration

**Purpose**: Connects voice agents to external tools (Google Workspace, Zapier, etc.)

**API Routes**:
- `/api/session` - Creates OpenAI Realtime session with MCP tools
- `/api/mcp/list-tools` - Lists available tools from an MCP server
- `/api/mcp/oauth/register` - Dynamically registers an OAuth client with the MCP server (stores nothing)
- `/api/mcp/oauth/token` - Exchanges the OAuth code for an access token (stores nothing)
- `/api/mcp/auth-info` - Fetches the MCP server's OAuth metadata (authorize/token URLs)

**Client-side**: `src/app/orb-showcase/GoogleWorkspaceConnector.tsx` manages MCP server UI and OAuth flow

**Storage**: MCP servers (including the bearer token) are persisted **only** in browser localStorage, key
`mcpServers:personalAssistant` — per browser and per origin, never in the database. The `WorkspaceCredential` table
exists but nothing reads or writes it yet. Tokens are never refreshed.

**Connect flow is two steps**: Step 1 "Authorize" (popup) only obtains a token; nothing is saved until Step 2
"Save Server" lists the tools and persists the connection. Closing the panel after Step 1 discards it.

**Important**: MCP servers include headers (like OAuth tokens) that are sent to OpenAI Realtime API as part of tool configuration

### UI Structure

**Main Page**: `src/app/page.tsx` renders `OrbShowcase` component wrapped in context providers

**OrbShowcase** (`src/app/orb-showcase/OrbShowcase.tsx`) is composition and layout only — the auth gate and the
header / orb / dock grid. Behaviour lives beside it, each piece testable on its own:
- `hooks/useMcpServers.ts` - connected tools, localStorage persistence, the tool-count label
- `hooks/useOrbVoiceSession.ts` - Realtime connect/disconnect, orb state + caption + audio analysis, spoken
  progress nudges (first use, stage graduation, streak)
- `hooks/useAudioPlaybackElement.ts` - the hidden `<audio>` the assistant plays into
- `lib/mcpServers.ts` - pure logic: send/delete approval gating (`computeRequireApproval`), `/api/session`
  payload, stored-data parsing. Unit-tested in `lib/mcpServers.test.ts`
- `SignInLanding.tsx`, `SettingsMenu.tsx`, `MicButton.tsx`, `ToolsOverlay.tsx`, `GraduationBanner.tsx`,
  `ThemeSwitcher.tsx` - presentational pieces

Don't grow OrbShowcase back into a god component: new behaviour goes in a hook or `lib/`, not inline.

**Contexts**:
- `TranscriptContext` - Manages conversation transcript breadcrumbs
- `EventContext` - Logs client/server events for debugging

**Components**:
- `src/app/components/orb/` - OrbVisualizer and related orb rendering logic
- `src/app/components/orb/hooks/` - useOrbAudioAnalysis, useOrbConversationState

### Database Schema (Prisma)

**Models**:
- `User` - User accounts with email, name, image
- `Account` - OAuth provider accounts (Google) with tokens
- `Session` - NextAuth sessions (used for database strategy, though we use JWT)
- `WorkspaceCredential` - Google Workspace OAuth tokens for MCP integration
- `OnboardingProgress`, `Contact`, `EmailCategory` - hands-free email onboarding state (see below)
- `CapabilityGroup`, `Capability`, `UserCapabilityProgress` - generic gamified skills checklist (see below)

**Note**: The app uses JWT session strategy but keeps the Prisma adapter to persist user accounts in the database. This hybrid approach requires careful JWT callback configuration.

## Hands-Free Email Feature

Orby's flagship feature: managing an entire inbox by voice, hands-off, driving-safe. Built across
`todo-handsfree-email.md`'s phased plan — read that file for full design rationale and the phase-by-phase build log
(including several architecture corrections discovered while implementing, documented inline per phase).

### The trust ladder (`OnboardingProgress.stage`, 0-4)

`src/app/types/onboarding.ts`'s `ONBOARDING_STAGE`: `Setup` (0) → `Priorities` (1) → `Listening` (2) → `Responding`
(3) → `Acting` (4). Stages 0-1 are screen-based setup (VIP contacts, categories); stages 2-4 are voice/hands-free,
each unlocking more capability. `getEmailStagePermissions(stage)` (`emailAgent/stagePermissions.ts`) is the single
source of truth for what's allowed at each stage — both the `emailAgent` instructions and any future runtime
enforcement should read from this, not duplicate the logic.

**Advancement is usage-evidence-based, not manual**: `computeAdvancedStage` (`emailAgent/stageAdvancement.ts`)
auto-advances a user once they've used the prerequisite capabilities enough times (`UserCapabilityProgress.useCount`,
thresholds `RESPONDING_UNLOCK_USES`/`ACTING_UNLOCK_USES`). Evaluated inside `POST /api/capabilities/:key/complete` on
every call.

### `emailAgent` (`src/app/agentConfigs/emailAgent/`)

A dedicated `RealtimeAgent`, separate from `personalAssistant`, built via `createEmailAgent({ stage, contacts,
categories })` — instructions are assembled **client-side per session** (this app has no server-side agent-assembly
step; `RealtimeAgent` objects are constructed in `OrbShowcase.tsx` and passed straight into `connect()`). Reached via
a stage-gated handoff: `createPersonalAssistantScenario({ stage, contacts, categories })` (in
`personalAssistant/index.ts`, alongside the original static `personalAssistantAgent`/`personalAssistantScenario`
exports which are untouched and still used by `App.tsx`/the scenario registry) only wires up the handoff once
`stage >= Listening`.

### Confirmation-before-irreversible-action (send/delete)

**This is the safety-critical piece — read `todo-handsfree-email.md`'s Phase 5 section before touching it.**

A pre-existing gap this feature closed: `/api/session` used to hard-code `require_approval: 'never'`, so every Gmail
tool call — including send and delete — auto-executed with zero confirmation. Now:
- `computeRequireApproval` (`orb-showcase/lib/mcpServers.ts`) classifies each connected MCP server's known tools via
  `classifyIrreversibleGmailAction` (`emailAgent/irreversibleActions.ts`) into explicit `always`/`never` approval
  buckets, sent per-session to `/api/session`.
- `useRealtimeSession.ts`'s `mcp_approval_request` handler (previously auto-approved everything) now checks the most
  recent user utterance (`lastUserUtteranceRef`, fed from `conversation.item.input_audio_transcription.completed`)
  against an exact, action-specific word via `utteranceConfirms` — never a generic "yes", never cross-accepting the
  wrong action's word. Approves only on a genuine match; denies (and still triggers `response.create`) otherwise.
- This applies **session-wide**, regardless of which agent is active or what onboarding stage the user is on — it
  also protects `personalAssistant`'s own pre-existing Gmail send capability, not just `emailAgent`.
- **Known API constraint**: approving an MCP call triggers immediate execution — there is no server-side
  pending/delay state to build a "cancel within N seconds" undo window into. The safety property is that the
  confirmation must exist *before* approval is granted, not as a post-approval cancellation.

### Gamified skills checklist (`CapabilityGroup`/`Capability`/`UserCapabilityProgress`)

Generic and reusable — **not** email-specific — so a future "Handsfree Calendar" or "Handsfree Slack" checklist just
adds a new `CapabilityGroup` row and its `Capability` rows, no schema changes. `prisma/seed.js` seeds the
`handsfree-email` group's 7 capabilities; **if `/api/capabilities` ever 500s with "capability group not seeded,"
re-run `npx prisma db seed`** (this dev environment's Postgres instance has been observed to reset between sessions,
wiping seed data and `_prisma_migrations` history — if that happens, re-baseline with
`prisma migrate resolve --applied <migration>` for each already-reflected migration before `prisma migrate deploy`).
`useOnboarding.ts` (`src/app/orb-showcase/onboarding/`) centralizes all reads/writes; `CapabilityChecklist.tsx` is
the header widget.

### To add a new "Handsfree X" domain later

1. Seed a new `CapabilityGroup` (key like `handsfree-calendar`) with its own `Capability` rows.
2. Build a dedicated agent factory (`createCalendarAgent({ stage, ... })`) following `emailAgent`'s pattern — narrow
   instructions, its own stage-permissions function if the trust-ladder concept applies there too.
3. Wire a stage-gated handoff from `personalAssistant` the same way `createPersonalAssistantScenario` does for
   `emailAgent`.
4. Reuse `CapabilityChecklist.tsx` as-is (it already renders whatever group `GET /api/capabilities` returns) or
   parameterize it if multiple groups need to show at once.

## Common Gotchas

### Never run `npm run build` while `npm run dev` is running
They share one `.next/` directory. A build replaces the dev server's chunks underneath it, and the dev
server then serves module references that no longer exist (`Cannot find module './996.js'`), or 404s on
routes that exist. Pages still return 200, but hydration dies — so client-driven UI like the canvas orb
silently stops painting while the server-rendered markup around it looks fine. Stop dev first:
`pkill -f "next dev" && npm run build && npm run dev`. To recover: `rm -rf .next` and restart dev.
Production build artefacts (`export-marker.json`, `prerender-manifest.json`, `*.nft.json`) sitting in
`.next/` while dev is running is the tell. This caused a P1 on 2026-09-12 — see
[`docs/orb-layout.md`](docs/orb-layout.md).

### Never size the orb with a `vh`/`dvh` term
The orb's budget is the viewport **minus the header and the dock**, not a fraction of the viewport. A
`dvh` cap is a hard-coded guess about the dock's height that goes stale the instant anyone changes the
dock — and when it does, the orb overflows its grid row off the top of the screen and under the dock
rather than shrinking, with no error and no scrollbar. It's sized by `aspect-ratio` + `h-full` +
`min-w-0 w-auto` against the row instead, so it adapts on its own. **Read
[`docs/orb-layout.md`](docs/orb-layout.md) before changing `OrbShowcase`'s orb sizing or anything in the
action dock (`MicButton`, `CapabilityChecklist`)** — it documents the full failure, why `min-w-0 w-auto`
is load-bearing, the `--orb-size`/`--orb-diameter` alignment contract, and the viewport matrix to re-run.
Verify at a short window (1280×540), not just a phone — that's where this class of bug appears first.

### NextAuth with JWT + Prisma Adapter
When using `session: { strategy: 'jwt' }` with `PrismaAdapter`, you must implement a `jwt` callback to capture user data during sign-in. Without it, the JWT token won't be populated and users will be stuck in an auth loop.

### Google OAuth Redirect URIs
For NextAuth Google provider, the authorized redirect URI must be exactly:
```
http://localhost:3000/api/auth/callback/google
```
No trailing slash, and must include `/google` at the end.

### MCP Server Configuration
MCP servers must include valid authentication headers (Bearer tokens, OAuth tokens, etc.) when passed to `/api/session`. The OpenAI Realtime API will use these headers when calling the MCP server's tools.

### Audio Element Management
The OrbShowcase creates a hidden `<audio>` element for Realtime API audio playback. This must be created client-side only (`typeof window !== 'undefined'`) and cleaned up on unmount to prevent memory leaks.

### Dynamic Route `params` Must Be Awaited
Next.js 15 makes `params` a `Promise` in route handlers with dynamic segments (e.g. `[key]`). Typing it as a plain object and accessing `params.key` synchronously still runs today but logs a console error on every request (`Route "..." used params.key. params should be awaited`). Type it `{ params: Promise<{ key: string }> }` and `const { key } = await params;`.

## Deployment (Railway)

See `DEPLOYMENT.md` for full Railway deployment guide. Key points:

- Build command: `npm install && npm run build`
- Start command: `npm run start`
- Required env vars: `OPENAI_API_KEY`, `DATABASE_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`, `GOOGLE_CLIENT_ID_LOGIN`, `GOOGLE_CLIENT_SECRET_LOGIN`
- Railway auto-detects Next.js and provides HTTPS (required for WebRTC)
- Use Railway Logs tab to debug MCP and session issues in production

## Adding New Agent Scenarios

1. Create new agent config file in `src/app/agentConfigs/yourScenario/`
2. Define `RealtimeAgent` instances with instructions, tools, and handoffs
3. Export agent array from `index.ts`
4. Add to `src/app/agentConfigs/index.ts`:
   - Add to `allAgentSets` record
   - Add label to `agentSetLabels`
5. Scenario will appear in UI dropdown automatically

Use the voice agent metaprompt at `src/app/agentConfigs/voiceAgentMetaprompt.txt` or the [Voice Agent Metaprompter GPT](https://chatgpt.com/g/g-678865c9fb5c81918fa28699735dd08e-voice-agent-metaprompt-gpt) for help creating prompts.

## Output Guardrails

Assistant messages are checked for safety before display. The guardrail logic uses a moderation API to detect policy violations. When a `response.text.delta` stream starts, messages are marked as `IN_PROGRESS`. Once `guardrail_tripped` or `response.done` events fire, messages are marked as `FAIL` or `PASS`.

Guardrail configuration is in `src/app/agentConfigs/guardrails.ts`.

<!-- gitnexus:start -->
# GitNexus — Code Intelligence

This project is indexed by GitNexus as **openai-realtime-agents** (1736 symbols, 2258 relationships, 33 execution flows). Use the GitNexus MCP tools to understand code, assess impact, and navigate safely.

> If any GitNexus tool warns the index is stale, run `npx gitnexus analyze` in terminal first.

## Always Do

- **MUST run impact analysis before editing any symbol.** Before modifying a function, class, or method, run `gitnexus_impact({target: "symbolName", direction: "upstream"})` and report the blast radius (direct callers, affected processes, risk level) to the user.
- **MUST run `gitnexus_detect_changes()` before committing** to verify your changes only affect expected symbols and execution flows.
- **MUST warn the user** if impact analysis returns HIGH or CRITICAL risk before proceeding with edits.
- When exploring unfamiliar code, use `gitnexus_query({query: "concept"})` to find execution flows instead of grepping. It returns process-grouped results ranked by relevance.
- When you need full context on a specific symbol — callers, callees, which execution flows it participates in — use `gitnexus_context({name: "symbolName"})`.

## Never Do

- NEVER edit a function, class, or method without first running `gitnexus_impact` on it.
- NEVER ignore HIGH or CRITICAL risk warnings from impact analysis.
- NEVER rename symbols with find-and-replace — use `gitnexus_rename` which understands the call graph.
- NEVER commit changes without running `gitnexus_detect_changes()` to check affected scope.

## Resources

| Resource | Use for |
|----------|---------|
| `gitnexus://repo/openai-realtime-agents/context` | Codebase overview, check index freshness |
| `gitnexus://repo/openai-realtime-agents/clusters` | All functional areas |
| `gitnexus://repo/openai-realtime-agents/processes` | All execution flows |
| `gitnexus://repo/openai-realtime-agents/process/{name}` | Step-by-step execution trace |

## CLI

| Task | Read this skill file |
|------|---------------------|
| Understand architecture / "How does X work?" | `.claude/skills/gitnexus/gitnexus-exploring/SKILL.md` |
| Blast radius / "What breaks if I change X?" | `.claude/skills/gitnexus/gitnexus-impact-analysis/SKILL.md` |
| Trace bugs / "Why is X failing?" | `.claude/skills/gitnexus/gitnexus-debugging/SKILL.md` |
| Rename / extract / split / refactor | `.claude/skills/gitnexus/gitnexus-refactoring/SKILL.md` |
| Tools, resources, schema reference | `.claude/skills/gitnexus/gitnexus-guide/SKILL.md` |
| Index, status, clean, wiki CLI commands | `.claude/skills/gitnexus/gitnexus-cli/SKILL.md` |

<!-- gitnexus:end -->
