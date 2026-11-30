// Pure logic for the user's connected MCP servers (tool connectors).
//
// Kept free of React and browser globals so it can be unit-tested directly —
// see mcpServers.test.ts. Anything that decides *what gets sent to OpenAI*
// (approval gating, headers, allowed tools) lives here, not in a component.

import { classifyIrreversibleGmailAction } from '@/app/agentConfigs/emailAgent/irreversibleActions';
import type { McpRequireApproval, McpServerConfig, McpServerRequestPayload } from '@/app/types/mcp';

// Connections are currently persisted per browser + origin only. A different
// browser, a private window, or localhost vs the deployed URL all start empty.
export const MCP_SERVERS_STORAGE_KEY = 'mcpServers:personalAssistant';

export function aggregateTools(servers: McpServerConfig[]): number {
  return servers.reduce((sum, server) => sum + (server.tools?.length ?? 0), 0);
}

export function describeToolCount(ready: boolean, servers: McpServerConfig[]): string {
  if (!ready) return 'Loading tools…';
  const total = aggregateTools(servers);
  return total > 0 ? `${total} tool${total === 1 ? '' : 's'}` : 'No tools connected';
}

// Gates send/delete Gmail tool calls behind explicit approval (see
// useRealtimeSession.ts's mcp_approval_request handling), while everything
// else on the server keeps auto-executing. Returns undefined (server-side
// default 'never' — no gating) if this server's tool list isn't known yet or
// contains nothing irreversible to gate.
//
// SAFETY-CRITICAL: see todo-handsfree-email.md Phase 5 before changing.
export function computeRequireApproval(server: McpServerConfig): McpRequireApproval | undefined {
  const toolNames = (server.tools ?? []).map((tool) => tool.name);
  if (toolNames.length === 0) return undefined;

  const always: string[] = [];
  const never: string[] = [];
  for (const name of toolNames) {
    if (classifyIrreversibleGmailAction(name)) {
      always.push(name);
    } else {
      never.push(name);
    }
  }

  if (always.length === 0) return undefined;
  return { always: { tool_names: always }, never: { tool_names: never } };
}

// Restores servers saved by an earlier visit, filling in fields older saves
// may lack. Returns [] for missing or corrupt data rather than throwing.
export function parseStoredServers(raw: string | null, makeId: () => string): McpServerConfig[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as McpServerConfig[]).map((server) => ({
      ...server,
      headers: (server.headers || []).map((header) => ({
        ...header,
        id: header.id ?? makeId(),
      })),
      status: server.status ?? 'connected',
      tools: server.tools ?? [],
    }));
  } catch (error) {
    console.warn('Failed to parse stored MCP servers', error);
    return [];
  }
}

export interface SessionRequestPayload {
  model: string;
  mcpServers: McpServerRequestPayload[];
}

// The body POSTed to /api/session. Servers in an error state are left out.
export function buildSessionPayload(servers: McpServerConfig[], model: string): SessionRequestPayload {
  return {
    model,
    mcpServers: servers
      .filter((server) => server.status !== 'error')
      .map<McpServerRequestPayload>((server) => ({
        label: server.label,
        server_url: server.serverUrl,
        headers: server.headers?.reduce<Record<string, string>>((acc, header) => {
          if (header.key) acc[header.key] = header.value;
          return acc;
        }, {}),
        allowed_tools:
          server.allowedTools && server.allowedTools.length ? { tool_names: server.allowedTools } : undefined,
        require_approval: computeRequireApproval(server),
      })),
  };
}
