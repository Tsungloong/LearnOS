import { ACTIVE_PRODUCT_PROFILE } from "../shared/product-profile.ts";

export function isLegacySurfaceHidden(surface: string): boolean {
  const showLegacySurfacesEnv = ACTIVE_PRODUCT_PROFILE.showLegacySurfacesEnv;
  const isExplicitlyShown = showLegacySurfacesEnv
    ? process.env[showLegacySurfacesEnv] === "1"
    : false;
  return ACTIVE_PRODUCT_PROFILE.hiddenLegacySurfaces.includes(surface) && !isExplicitlyShown;
}
