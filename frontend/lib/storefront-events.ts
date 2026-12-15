import {
  ASK_ZENI_EVENT_NAME,
  COMPARE_STORAGE_KEY,
  QUICK_VIEW_EVENT_NAME,
  type StorefrontCompareItem,
} from '@shared/storefront-tools';

export function dispatchAskZeni(prompt: string) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(ASK_ZENI_EVENT_NAME, { detail: { prompt: prompt.trim() } }));
}

export function openProductQuickView(item: StorefrontCompareItem) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(QUICK_VIEW_EVENT_NAME, { detail: { item } }));
}

export function readCompareItems(): StorefrontCompareItem[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = JSON.parse(localStorage.getItem(COMPARE_STORAGE_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.slice(0, 3) : [];
  } catch {
    return [];
  }
}
