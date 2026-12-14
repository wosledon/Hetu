/** 列宽持久化键前缀（localStorage） */
export const WIDTH_STORAGE_PREFIX = 'hetu-col-width:'

export function readStoredWidth(key: string | undefined, fallback: number, min: number, max: number): number {
  if (!key) return fallback
  try {
    const saved = Number(localStorage.getItem(WIDTH_STORAGE_PREFIX + key))
    return Number.isFinite(saved) && saved >= min && saved <= max ? saved : fallback
  } catch {
    return fallback
  }
}