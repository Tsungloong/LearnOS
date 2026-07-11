/** Stable public engine facade; implementation is split into domain layers under ./engine/. */
/** Stable public engine facade; implementation is split into domain layers under ./engine/. */
import { EngineDeskApi } from "./engine/desk-api.ts";
export { WELL_KNOWN_SKILL_PATHS } from "./engine/helpers.ts";

export class HanaEngine extends EngineDeskApi {}
export { HanaEngine as LearnOSEngine };
