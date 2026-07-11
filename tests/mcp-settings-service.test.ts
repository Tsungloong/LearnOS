import { describe, expect, it, vi } from 'vitest';
import { McpSettingsService } from '../plugins/mcp/lib/mcp-runtime/settings.ts';

function makePorts() {
  let config = {
    enabled: false,
    connectors: [{ id: 'notion', name: 'Notion' }],
  };
  return {
    getConfig: vi.fn(() => config),
    setEnabled: vi.fn(async (enabled) => {
      config = { ...config, enabled };
    }),
    addConnector: vi.fn((input) => ({ id: String(input.id), name: String(input.name) })),
    updateConnector: vi.fn(async (connectorId) => ({ id: connectorId, name: 'Updated' })),
    removeConnector: vi.fn(async () => undefined),
    startConnector: vi.fn(async (connectorId) => ({ id: connectorId, name: 'Notion' })),
    stopConnector: vi.fn(async () => undefined),
    refreshTools: vi.fn(async () => [{ name: 'search' }]),
    updateAgentMcpConnector: vi.fn(async () => undefined),
  };
}

describe('McpSettingsService boundary', () => {
  it('coordinates connector commands only through declared ports', async () => {
    const ports = makePorts();
    const service = new McpSettingsService(ports);

    const result = await service.handleAction({
      action: 'mcp.connector.add',
      payload: {
        id: 'github',
        name: 'GitHub',
        url: 'https://mcp.github.com/mcp',
        enableGlobal: true,
      },
    });

    expect(ports.setEnabled).toHaveBeenCalledWith(true);
    expect(ports.addConnector).toHaveBeenCalledWith(expect.objectContaining({
      id: 'github',
      name: 'GitHub',
    }));
    expect(result.settingsUpdate).toMatchObject({
      status: 'applied',
      action: 'mcp.connector.add',
      key: 'mcp.connector.github',
      changes: [
        expect.objectContaining({ after: 'added' }),
        expect.objectContaining({ key: 'mcp.enabled', after: 'true' }),
      ],
    });
  });

  it('routes per-agent tool state without exposing runtime state', async () => {
    const ports = makePorts();
    const service = new McpSettingsService(ports);

    await service.handleAction({
      action: 'mcp.agent.tool.enable',
      agentId: 'teacher',
      payload: { connectorId: 'notion', toolName: 'search', enabled: true },
    });

    expect(ports.updateAgentMcpConnector).toHaveBeenCalledWith(
      'teacher',
      'notion',
      { tools: { search: true } },
    );
  });
});
