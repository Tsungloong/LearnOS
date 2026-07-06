import { isLegacySurfaceHidden } from "../core/legacy-surfaces.ts";
import { createCharacterCardsRoute } from "./routes/character-cards.ts";
import { createChannelsRoute } from "./routes/channels.ts";
import { createDmRoute } from "./routes/dm.ts";
import { createBridgeRoute } from "./routes/bridge.ts";
import { createDiaryRoute } from "./routes/diary.ts";

const DEFAULT_FACTORIES = {
  characterCards: createCharacterCardsRoute,
  channels: createChannelsRoute,
  dm: createDmRoute,
  bridge: createBridgeRoute,
  diary: createDiaryRoute,
};

export function registerLegacyApiRoutes(app, { engine, hub, bridgeManagerRef }, factories = DEFAULT_FACTORIES) {
  if (!isLegacySurfaceHidden("character-cards")) {
    app.route("/api", factories.characterCards(engine));
  }
  if (!isLegacySurfaceHidden("channels")) {
    app.route("/api", factories.channels(engine, hub));
  }
  if (!isLegacySurfaceHidden("dm")) {
    app.route("/api", factories.dm(engine, hub));
  }
  if (!isLegacySurfaceHidden("bridge")) {
    app.route("/api", factories.bridge(engine, bridgeManagerRef));
  }
  if (!isLegacySurfaceHidden("diary")) {
    app.route("/api", factories.diary(engine));
  }
}
