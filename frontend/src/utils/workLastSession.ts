/**
 * 最近打开的编码会话（projectId + sessionId）。
 * URL 参数只在带参访问时有效——点导航栏「Code」进去的是裸 /code，参数丢了会话还是回不来。
 * sessionStorage 按标签页保存，覆盖「切走再回来」与「刷新」，关掉标签页即忘。
 */
const LAST_SESSION_KEY = 'hetu:code-last-session'

export const readLastSession = (): { projectId?: string; sessionId?: string } => {
  try {
    const raw = sessionStorage.getItem(LAST_SESSION_KEY)
    const parsed = raw ? (JSON.parse(raw) as { projectId?: string; sessionId?: string }) : {}
    return typeof parsed.sessionId === 'string' && parsed.sessionId ? parsed : {}
  } catch {
    return {}
  }
}

export const writeLastSession = (projectId?: string, sessionId?: string) => {
  try {
    if (projectId && sessionId) sessionStorage.setItem(LAST_SESSION_KEY, JSON.stringify({ projectId, sessionId }))
    else sessionStorage.removeItem(LAST_SESSION_KEY)
  } catch { /* 隐私模式下 sessionStorage 不可写，忽略 */ }
}