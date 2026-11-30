"use client";

import { useEffect, useState } from 'react';
import { v4 as uuidv4 } from 'uuid';
import type { McpServerConfig } from '@/app/types/mcp';
import { MCP_SERVERS_STORAGE_KEY, describeToolCount, parseStoredServers } from '../lib/mcpServers';

// The user's connected MCP servers, persisted to localStorage.
//
// `ready` stays false until the saved list has been read, so nothing writes
// an empty list over a real one during the first render.
export function useMcpServers() {
  const [servers, setServers] = useState<McpServerConfig[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setServers(parseStoredServers(window.localStorage.getItem(MCP_SERVERS_STORAGE_KEY), uuidv4));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    window.localStorage.setItem(MCP_SERVERS_STORAGE_KEY, JSON.stringify(servers));
  }, [servers, ready]);

  return {
    servers,
    setServers,
    ready,
    isConnected: servers.length > 0,
    toolLabel: describeToolCount(ready, servers),
  };
}
