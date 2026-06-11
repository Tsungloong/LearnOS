export type BridgePlatformId = "wechat" | "telegram" | "feishu" | "qq";

export type ProductProfile = {
  id: "default" | "education";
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

export const ACTIVE_PRODUCT_PROFILE = EDUCATION_PRODUCT_PROFILE;
