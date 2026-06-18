export type BridgePlatformId = "wechat" | "telegram" | "feishu" | "qq";

export type ProductProfile = {
  id: "default" | "education" | "learnos";
  exposesComputerUse: boolean;
  educationPluginEnabled: boolean;
  defaultBridgePlatforms: readonly BridgePlatformId[];
};

export const DEFAULT_PRODUCT_PROFILE: ProductProfile = {
  id: "default",
  exposesComputerUse: true,
  educationPluginEnabled: false,
  defaultBridgePlatforms: ["wechat", "telegram", "feishu", "qq"],
};

export const EDUCATION_PRODUCT_PROFILE: ProductProfile = {
  id: "education",
  exposesComputerUse: false,
  educationPluginEnabled: true,
  defaultBridgePlatforms: ["wechat", "qq"],
};

export const LEARNOS_PRODUCT_PROFILE: ProductProfile = {
  id: "learnos",
  exposesComputerUse: false,
  educationPluginEnabled: true,
  defaultBridgePlatforms: ["wechat", "qq"],
};

export const ACTIVE_PRODUCT_PROFILE = LEARNOS_PRODUCT_PROFILE;
