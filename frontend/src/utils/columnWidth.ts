/** 列宽持久化键前缀（localStorage） */
export const WIDTH_STORAGE_PREFIX = 'hetu-col-width:'

/** 会话区舒适宽度下限：内容 max-w-4xl(896) + 两侧 sm:px-6(48)；其他面板拉伸只允许占用其两侧留白 */
export const CHAT_COMFORT_WIDTH = 944

export function readStoredWidth(key: string | undefined, fallback: number, min: number, max: number): number {
  if (!key) return fallback
  try {
    const saved = Number(localStorage.getItem(WIDTH_STORAGE_PREFIX + key))
    return Number.isFinite(saved) && saved >= min && saved <= max ? saved : fallback
  } catch {
    return fallback
  }
}