export type BridgePlatformId = "wechat" | "telegram" | "feishu" | "qq";

export type ProductProfile = {
  id: "default" | "education" | "learnos";
  exposesComputerUse: boolean;
  educationPluginEnabled: boolean;
  defaultBridgePlatforms: readonly BridgePlatformId[];
  hiddenLegacySurfaces: readonly string[];
  showLegacySurfacesEnv?: string;
};

const NO_HIDDEN_LEGACY_SURFACES = [] as const;

export const DEFAULT_PRODUCT_PROFILE: ProductProfile = {
  id: "default",
  exposesComputerUse: true,
  educationPluginEnabled: false,
  defaultBridgePlatforms: ["wechat", "telegram", "feishu", "qq"],
  hiddenLegacySurfaces: NO_HIDDEN_LEGACY_SURFACES,
};

export const EDUCATION_PRODUCT_PROFILE: ProductProfile = {
  id: "education",
  exposesComputerUse: false,
  educationPluginEnabled: true,
  defaultBridgePlatforms: ["wechat", "qq"],
  hiddenLegacySurfaces: NO_HIDDEN_LEGACY_SURFACES,
};

export const LEARNOS_PRODUCT_PROFILE: ProductProfile = {
  id: "learnos",
  exposesComputerUse: false,
  educationPluginEnabled: true,
  defaultBridgePlatforms: ["wechat", "qq"],
  hiddenLegacySurfaces: [
    "bridge",
    "channels",
    "dm",
    "character-cards",
    "experiments",
    "diary",
    "plugin-marketplace",
    "skills-marketplace",
  ],
  showLegacySurfacesEnv: "LEARNOS_SHOW_LEGACY_SURFACES",
};

export const ACTIVE_PRODUCT_PROFILE = LEARNOS_PRODUCT_PROFILE;
