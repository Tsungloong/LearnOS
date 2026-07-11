

/* eslint-disable @typescript-eslint/no-explicit-any -- EventBus payload contracts are runtime validated */

export function textOrNull(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
