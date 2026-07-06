import { useStore } from '../stores';
import { useSettingsStore } from '../settings/store';

export function isLegacySurfaceHidden(surface: string): boolean {
  const product = useStore.getState().activeServerConnection?.product
    ?? useSettingsStore.getState().activeServerConnection?.product;
  if (!product || product.showLegacySurfaces === true) return false;
  return Array.isArray(product.hiddenLegacySurfaces)
    && product.hiddenLegacySurfaces.includes(surface);
}
