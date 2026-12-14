/**
 * 系统字体枚举：优先 Local Font Access API（Chromium / WebView2），
 * 不可用或用户拒绝授权时回退到跨平台常见字体列表，保证任何环境都有可选项。
 */

interface LocalFontData {
  family: string
  fullName: string
  postscriptName: string
  style: string
}

declare global {
  interface Window {
    queryLocalFonts?: () => Promise<LocalFontData[]>
  }
}

/** 回退列表：覆盖 Windows / macOS / Linux 常见中英文字体 */
export const FALLBACK_FONTS = [
  'Arial',
  'Calibri',
  'Cambria',
  'Cascadia Code',
  'Consolas',
  'Courier New',
  'Georgia',
  'HarmonyOS Sans SC',
  'Helvetica Neue',
  'Inter',
  'JetBrains Mono',
  'LXGW WenKai',
  'Microsoft YaHei',
  'Noto Sans SC',
  'Noto Serif SC',
  'PingFang SC',
  'Roboto',
  'Segoe UI',
  'SimSun',
  'Songti SC',
  'Source Han Sans SC',
  'Source Han Serif SC',
  'Tahoma',
  'Times New Roman',
  'Trebuchet MS',
  'Verdana',
  'Verdana Pro',
  'WenQuanYi Micro Hei',
]

/** 枚举系统已安装字体族（去重排序）；API 不可用 / 拒绝授权时返回回退列表 */
export async function querySystemFonts(): Promise<string[]> {
  if (typeof window.queryLocalFonts === 'function') {
    try {
      const fonts = await window.queryLocalFonts()
      const families = [...new Set(fonts.map((f) => f.family).filter(Boolean))]
      if (families.length > 0) return families.sort((a, b) => a.localeCompare(b))
    } catch {
      // 用户拒绝授权或宿主不支持：走回退列表
    }
  }
  return FALLBACK_FONTS
}