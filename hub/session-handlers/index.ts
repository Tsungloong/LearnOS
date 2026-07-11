import { registerAgentProviderHandlers } from './agent-provider.ts';
import { registerSessionDomainHandlers } from './session.ts';

/* eslint-disable @typescript-eslint/no-explicit-any -- EventBus payload contracts are runtime validated */

export function registerSessionHandlers({ bus, engine, getBridgeManager }: any): Array<() => void> {
  return [
    ...registerSessionDomainHandlers({ bus, engine, getBridgeManager }),
    ...registerAgentProviderHandlers({ bus, engine }),
  ];
}
