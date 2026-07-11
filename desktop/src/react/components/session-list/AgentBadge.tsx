import { memo } from 'react';
import type { Agent } from '../../types';
import { AgentAvatar, resolveAgentDisplayInfo } from '../../utils/agent-display';
import styles from '../SessionList.module.css';

export const AgentBadge = memo(function AgentBadge({ agentId, agentName, agents }: {
  agentId: string;
  agentName: string | null;
  agents: Agent[];
}) {
  const info = resolveAgentDisplayInfo({
    id: agentId,
    agents,
    fallbackAgentName: agentName || agentId,
  });

  return (
    <AgentAvatar
      info={info}
      className={styles.sessionAgentBadge}
      title={agentName || agentId}
    />
  );
});
