import { createSettingsUpdate } from '../../../../lib/tools/settings-update-result.ts';
import {
  connectorIdFromPayload,
  connectorInputFromPayload,
  connectorPatchFromPayload,
  isPlainObject,
  normalizeBoolean,
  stringOrEmpty,
} from './shared.ts';

type ConnectorSummary = {
  id: string;
  name?: string;
};

type McpSettingsConfig = {
  enabled: boolean;
  connectors: ConnectorSummary[];
};

type SettingsActionInput = {
  action?: string;
  payload?: unknown;
  agentId?: string | null;
};

export type McpSettingsPorts = {
  getConfig: () => McpSettingsConfig;
  setEnabled: (enabled: boolean) => Promise<unknown>;
  addConnector: (input: unknown) => ConnectorSummary;
  updateConnector: (connectorId: string, patch: unknown) => Promise<ConnectorSummary>;
  removeConnector: (connectorId: string) => Promise<unknown>;
  startConnector: (connectorId: string) => Promise<ConnectorSummary>;
  stopConnector: (connectorId: string) => Promise<unknown>;
  refreshTools: (connectorId: string) => Promise<unknown[]>;
  updateAgentMcpConnector: (
    agentId: string,
    connectorId: string,
    patch: Record<string, unknown>,
  ) => Promise<unknown>;
};

/** Translates settings commands into explicit MCP domain operations. */
export class McpSettingsService {
  readonly #ports: McpSettingsPorts;

  constructor(ports: McpSettingsPorts) {
    this.#ports = ports;
  }

  async handleAction({ action, payload = {}, agentId = null }: SettingsActionInput = {}) {
    const input = isPlainObject(payload) ? payload as Record<string, unknown> : {};
    const changes = [];
    let key = action || 'mcp';
    let title = 'MCP settings updated';
    let summary = 'MCP settings were updated.';

    switch (action) {
      case 'mcp.global.enabled': {
        const before = this.#ports.getConfig().enabled === true;
        const enabled = normalizeBoolean(input.enabled ?? input.value, 'enabled');
        await this.#ports.setEnabled(enabled);
        key = 'mcp.enabled';
        title = enabled ? 'MCP enabled' : 'MCP disabled';
        summary = enabled ? 'MCP connectors are enabled globally.' : 'MCP connectors are disabled globally.';
        changes.push({ key, label: 'MCP', before: String(before), after: String(enabled) });
        break;
      }

      case 'mcp.connector.add': {
        const beforeEnabled = this.#ports.getConfig().enabled === true;
        if (input.enableGlobal === true && !beforeEnabled) await this.#ports.setEnabled(true);
        const connector = this.#ports.addConnector(connectorInputFromPayload(input));
        key = `mcp.connector.${connector.id}`;
        title = 'MCP connector added';
        summary = `Added MCP connector ${connector.name || connector.id}.`;
        changes.push({ key, label: connector.name || connector.id, before: '', after: 'added' });
        if (input.enableGlobal === true && !beforeEnabled) {
          changes.push({ key: 'mcp.enabled', label: 'MCP', before: 'false', after: 'true' });
        }
        break;
      }

      case 'mcp.connector.update': {
        const connectorId = connectorIdFromPayload(input);
        const connector = await this.#ports.updateConnector(connectorId, connectorPatchFromPayload(input));
        key = `mcp.connector.${connector.id}`;
        title = 'MCP connector updated';
        summary = `Updated MCP connector ${connector.name || connector.id}.`;
        changes.push({ key, label: connector.name || connector.id, before: 'configured', after: 'updated' });
        break;
      }

      case 'mcp.connector.remove': {
        const connectorId = connectorIdFromPayload(input);
        const connector = this.#findConnector(connectorId);
        await this.#ports.removeConnector(connectorId);
        key = `mcp.connector.${connectorId}`;
        title = 'MCP connector removed';
        summary = `Removed MCP connector ${connector?.name || connectorId}.`;
        changes.push({ key, label: connector?.name || connectorId, before: 'present', after: 'removed' });
        break;
      }

      case 'mcp.connector.start': {
        const connectorId = connectorIdFromPayload(input);
        const connector = await this.#ports.startConnector(connectorId);
        key = `mcp.connector.${connector.id}`;
        title = 'MCP connector started';
        summary = `Started MCP connector ${connector.name || connector.id}.`;
        changes.push({ key, label: connector.name || connector.id, before: 'stopped', after: 'running' });
        break;
      }

      case 'mcp.connector.stop': {
        const connectorId = connectorIdFromPayload(input);
        const connector = this.#findConnector(connectorId);
        await this.#ports.stopConnector(connectorId);
        key = `mcp.connector.${connectorId}`;
        title = 'MCP connector stopped';
        summary = `Stopped MCP connector ${connector?.name || connectorId}.`;
        changes.push({ key, label: connector?.name || connectorId, before: 'running', after: 'stopped' });
        break;
      }

      case 'mcp.connector.refresh_tools': {
        const connectorId = connectorIdFromPayload(input);
        const tools = await this.#ports.refreshTools(connectorId);
        const connector = this.#findConnector(connectorId);
        key = `mcp.connector.${connectorId}.tools`;
        title = 'MCP tools refreshed';
        summary = `Refreshed ${tools.length} MCP tools for ${connector?.name || connectorId}.`;
        changes.push({ key, label: `${connector?.name || connectorId} tools`, before: 'cached', after: String(tools.length) });
        break;
      }

      case 'mcp.agent.connector.enable': {
        const targetAgentId = agentId || stringOrEmpty(input.agentId);
        const connectorId = connectorIdFromPayload(input);
        const enabled = normalizeBoolean(input.enabled ?? input.value, 'enabled');
        await this.#ports.updateAgentMcpConnector(targetAgentId, connectorId, { enabled });
        const connector = this.#findConnector(connectorId);
        key = `mcp.agent.${targetAgentId}.connector.${connectorId}`;
        title = enabled ? 'MCP connector enabled for agent' : 'MCP connector disabled for agent';
        summary = `${connector?.name || connectorId} is ${enabled ? 'enabled' : 'disabled'} for this agent.`;
        changes.push({ key, label: connector?.name || connectorId, before: '', after: String(enabled) });
        break;
      }

      case 'mcp.agent.tool.enable': {
        const targetAgentId = agentId || stringOrEmpty(input.agentId);
        const connectorId = connectorIdFromPayload(input);
        const toolName = stringOrEmpty(input.toolName || input.name);
        if (!toolName) throw new Error('toolName is required');
        const enabled = normalizeBoolean(input.enabled ?? input.value, 'enabled');
        await this.#ports.updateAgentMcpConnector(targetAgentId, connectorId, { tools: { [toolName]: enabled } });
        key = `mcp.agent.${targetAgentId}.connector.${connectorId}.tool.${toolName}`;
        title = enabled ? 'MCP tool enabled for agent' : 'MCP tool disabled for agent';
        summary = `${connectorId}/${toolName} is ${enabled ? 'enabled' : 'disabled'} for this agent.`;
        changes.push({ key, label: `${connectorId}/${toolName}`, before: '', after: String(enabled) });
        break;
      }

      default:
        throw new Error(`Unknown MCP settings action: ${action}`);
    }

    return {
      settingsUpdate: createSettingsUpdate({ status: 'applied', action, key, title, summary, changes }),
    };
  }

  #findConnector(connectorId: string) {
    return this.#ports.getConfig().connectors.find((item) => item.id === connectorId);
  }
}
