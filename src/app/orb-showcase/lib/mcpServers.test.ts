import { describe, expect, it } from 'vitest';
import type { McpServerConfig } from '@/app/types/mcp';
import {
  aggregateTools,
  buildSessionPayload,
  computeRequireApproval,
  describeToolCount,
  parseStoredServers,
} from './mcpServers';

const server = (overrides: Partial<McpServerConfig> = {}): McpServerConfig => ({
  id: 's1',
  label: 'GoogleWorkspace',
  serverUrl: 'https://example.test/mcp',
  headers: [{ id: 'h1', key: 'Authorization', value: 'Bearer abc' }],
  status: 'connected',
  tools: [],
  ...overrides,
} as McpServerConfig);

const tools = (...names: string[]) => names.map((name) => ({ name }));

describe('computeRequireApproval (send/delete safety gate)', () => {
  it('gates Gmail send and delete/trash, and lets everything else auto-run', () => {
    const result = computeRequireApproval(
      server({ tools: tools('send_gmail_message', 'delete_gmail_message', 'trash_gmail_message', 'search_gmail_messages', 'list_calendars') }),
    );
    expect(result).toEqual({
      always: { tool_names: ['send_gmail_message', 'delete_gmail_message', 'trash_gmail_message'] },
      never: { tool_names: ['search_gmail_messages', 'list_calendars'] },
    });
  });

  it('returns undefined when the tool list is unknown or has nothing irreversible', () => {
    expect(computeRequireApproval(server({ tools: [] }))).toBeUndefined();
    expect(computeRequireApproval(server({ tools: tools('list_calendars', 'search_gmail_messages') }))).toBeUndefined();
  });

  it('does not gate non-Gmail tools that merely mention send', () => {
    expect(computeRequireApproval(server({ tools: tools('send_slack_message') }))).toBeUndefined();
  });
});

describe('buildSessionPayload', () => {
  it('maps servers to the /api/session shape with headers and approval', () => {
    const payload = buildSessionPayload([server({ tools: tools('send_gmail_message'), allowedTools: ['send_gmail_message'] })], 'm');
    expect(payload.model).toBe('m');
    expect(payload.mcpServers).toHaveLength(1);
    expect(payload.mcpServers[0]).toMatchObject({
      label: 'GoogleWorkspace',
      server_url: 'https://example.test/mcp',
      headers: { Authorization: 'Bearer abc' },
      allowed_tools: { tool_names: ['send_gmail_message'] },
      require_approval: { always: { tool_names: ['send_gmail_message'] } },
    });
  });

  it('leaves out servers in an error state', () => {
    expect(buildSessionPayload([server({ status: 'error' })], 'm').mcpServers).toEqual([]);
  });
});

describe('parseStoredServers', () => {
  const id = () => 'generated';

  it('returns [] for missing, corrupt, or non-array data', () => {
    expect(parseStoredServers(null, id)).toEqual([]);
    expect(parseStoredServers('{not json', id)).toEqual([]);
    expect(parseStoredServers('{"a":1}', id)).toEqual([]);
  });

  it('fills in fields older saves lack', () => {
    const [restored] = parseStoredServers(JSON.stringify([{ label: 'x', serverUrl: 'u', headers: [{ key: 'k', value: 'v' }] }]), id);
    expect(restored.status).toBe('connected');
    expect(restored.tools).toEqual([]);
    expect(restored.headers?.[0].id).toBe('generated');
  });
});

describe('tool counts', () => {
  it('counts tools across servers and labels them', () => {
    const servers = [server({ tools: tools('a', 'b') }), server({ tools: tools('c') })];
    expect(aggregateTools(servers)).toBe(3);
    expect(describeToolCount(true, servers)).toBe('3 tools');
    expect(describeToolCount(true, [server({ tools: tools('a') })])).toBe('1 tool');
    expect(describeToolCount(true, [])).toBe('No tools connected');
    expect(describeToolCount(false, servers)).toBe('Loading tools…');
  });
});
