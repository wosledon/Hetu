import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AccentKey, BackgroundKey, RegionPaletteKey } from '../utils/appearance';
import { DEFAULT_DYNAMIC_NAV_ITEMS, DEFAULT_FIXED_NAV_ITEMS } from '../utils/navItems';

type Theme = 'light' | 'dark' | 'system';
type SecondaryMenuStyle = 'flat' | 'collapsed';
type NavStyle = 'top' | 'vertical' | 'verticalList';
/** 提示气泡样式：卡片（毛玻璃）/ 实底 / 描边 */
export type TooltipStyle = 'card' | 'solid' | 'outline';
/** 提示气泡弹出方向：auto 跟随元素位置（贴左导轨向右，其余向上） */
export type TooltipSidePref = 'auto' | 'top' | 'bottom' | 'left' | 'right';
/** 项目树分组依据：分类 / 项目分组 / 连接方式 / 不分组 */
export type ProjectGroupBy = 'category' | 'group' | 'connection' | 'none';
/** 项目树排序依据：手动排序 / 名称 / 更新时间 / 会话数 */
export type ProjectSortBy = 'manual' | 'name' | 'updated' | 'sessions';

interface UIState {
  appName: string;
  assistantName: string;
  assistantPersona: string;
  theme: Theme;
  /** 主题配色（全软件强调色） */
  accent: AccentKey;
  /** 画布背景 */
  background: BackgroundKey;
  /** 工作区区域配色（导航 / 次级栏 / 列表 / 内容 / 卡片） */
  regionPalette: RegionPaletteKey;
  /** 毛玻璃（亚克力）材质开关 */
  glass: boolean;
  /** 界面字体：预设 key（system/sans/serif）或自定义字体名 */
  fontFamily: string;
  /** 正文字号（px，作用于 html） */
  fontSize: number;
  /** 界面缩放（百分比，100 = 原始大小） */
  uiZoom: number;
  sidebarCollapsed: boolean;
  secondaryMenuStyle: SecondaryMenuStyle;
  /** Code 页项目树的分组方式 */
  projectGroupBy: ProjectGroupBy;
  /** Code 页项目树的排序方式 */
  projectSortBy: ProjectSortBy;
  navStyle: NavStyle;
  /** 垂直列表导航是否折叠为窄导轨（仅 verticalList 生效） */
  navCollapsed: boolean;
  /** 悬停提示气泡样式 */
  tooltipStyle: TooltipStyle;
  /** 悬停提示气泡弹出方向 */
  tooltipSide: TooltipSidePref;
  /** 笔记页当前浏览的父级笔记；为空表示根级 */
  selectedNoteParentId?: string;
  /** 当前打开的笔记 Id（跨侧栏 / 列表 / 编辑器联动） */
  selectedNoteId?: string;
  selectedTagId?: string;
  searchQuery: string;
  /** 固定区导航项（有序）：始终显示在导航中，不受开关控制 */
  fixedNavItems: string[];
  /** 动态区导航项（有序）：是否显示由 pinnedNavItems 决定 */
  dynamicNavItems: string[];
  /** 动态区中「已开启」的项（有序）：显示在导航里，未开启的收在「更多」 */
  pinnedNavItems: string[];
  /** 动态区在导航中直接显示的最大条目数（超出收进「更多」）；0 表示不限 */
  dynamicNavLimit: number;
  /** 垂直列表展开态导航宽度（px），右缘手柄拖拽调整 */
  railWidth: number;
  lastMoreItem: string | null;
  setAppName: (name: string) => void;
  setAssistantName: (name: string) => void;
  setAssistantPersona: (persona: string) => void;
  setTheme: (theme: Theme) => void;
  setAccent: (accent: AccentKey) => void;
  setBackground: (background: BackgroundKey) => void;
  setRegionPalette: (palette: RegionPaletteKey) => void;
  setGlass: (glass: boolean) => void;
  setFontFamily: (fontFamily: string) => void;
  setFontSize: (fontSize: number) => void;
  setUiZoom: (uiZoom: number) => void;
  toggleSidebar: () => void;
  setSecondaryMenuStyle: (style: SecondaryMenuStyle) => void;
  setProjectGroupBy: (groupBy: ProjectGroupBy) => void;
  setProjectSortBy: (sortBy: ProjectSortBy) => void;
  setNavStyle: (style: NavStyle) => void;
  toggleNav: () => void;
  setTooltipStyle: (style: TooltipStyle) => void;
  setTooltipSide: (side: TooltipSidePref) => void;
  setSelectedNoteParentId: (id?: string) => void;
  setSelectedNoteId: (id?: string) => void;
  setSelectedTagId: (id?: string) => void;
  setSearchQuery: (query: string) => void;
  setFixedNavItems: (items: string[]) => void;
  setDynamicNavItems: (items: string[]) => void;
  setPinnedNavItems: (items: string[]) => void;
  setDynamicNavLimit: (limit: number) => void;
  setRailWidth: (width: number) => void;
  setLastMoreItem: (path: string | null) => void;
}

export const useUIStore = create<UIState>()(
  persist(
    (set) => ({
      appName: 'Hetu',
      assistantName: 'AI 助手',
      assistantPersona: '',
      theme: 'light',
      accent: 'blue',
      background: 'solid',
      regionPalette: 'default',
      glass: true,
      fontFamily: 'system',
      fontSize: 16,
      uiZoom: 100,
      sidebarCollapsed: false,
      secondaryMenuStyle: 'flat',
      projectGroupBy: 'category',
      projectSortBy: 'manual',
      navStyle: 'top',
      navCollapsed: false,
      tooltipStyle: 'card',
      tooltipSide: 'auto',
      selectedNoteParentId: undefined,
      selectedNoteId: undefined,
      selectedTagId: undefined,
      searchQuery: '',
      fixedNavItems: DEFAULT_FIXED_NAV_ITEMS,
      dynamicNavItems: DEFAULT_DYNAMIC_NAV_ITEMS,
      pinnedNavItems: [],
      dynamicNavLimit: 0,
      railWidth: 208,
      lastMoreItem: null,
      setAppName: (name) => set({ appName: name }),
      setAssistantName: (name) => set({ assistantName: name }),
      setAssistantPersona: (persona) => set({ assistantPersona: persona }),
      setTheme: (theme) => set({ theme }),
      setAccent: (accent) => set({ accent }),
      setBackground: (background) => set({ background }),
      setRegionPalette: (regionPalette) => set({ regionPalette }),
      setGlass: (glass) => set({ glass }),
      setFontFamily: (fontFamily) => set({ fontFamily }),
      setFontSize: (fontSize) => set({ fontSize }),
      setUiZoom: (uiZoom) => set({ uiZoom }),
      toggleSidebar: () => set((state) => ({ sidebarCollapsed: !state.sidebarCollapsed })),
      setSecondaryMenuStyle: (style) => set({ secondaryMenuStyle: style }),
      setProjectGroupBy: (groupBy) => set({ projectGroupBy: groupBy }),
      setProjectSortBy: (sortBy) => set({ projectSortBy: sortBy }),
      setNavStyle: (style) => set({ navStyle: style }),
      toggleNav: () => set((state) => ({ navCollapsed: !state.navCollapsed })),
      setTooltipStyle: (style) => set({ tooltipStyle: style }),
      setTooltipSide: (side) => set({ tooltipSide: side }),
      setSelectedNoteParentId: (id) => set({ selectedNoteParentId: id, selectedTagId: undefined }),
      setSelectedNoteId: (id) => set({ selectedNoteId: id }),
      setSelectedTagId: (id) => set({ selectedTagId: id, selectedNoteParentId: undefined }),
      setSearchQuery: (query) => set({ searchQuery: query }),
      setFixedNavItems: (items) => set({ fixedNavItems: items }),
      setDynamicNavItems: (items) => set({ dynamicNavItems: items }),
      setPinnedNavItems: (items) => set({ pinnedNavItems: items }),
      setDynamicNavLimit: (limit) => set({ dynamicNavLimit: limit }),
      setRailWidth: (width) => set({ railWidth: width }),
      setLastMoreItem: (path) => set({ lastMoreItem: path }),
    }),
    {
      name: 'hetu-ui',
      version: 11,
      migrate: (persistedState: unknown, version: number) => {
        const state = persistedState as { pinnedNavItems?: string[]; fixedNavItems?: string[]; dynamicNavItems?: string[] } | null
        if (state && Array.isArray(state.pinnedNavItems)) {
          if (version < 2) {
            state.pinnedNavItems = state.pinnedNavItems.flatMap((p) =>
              p === '/tasks' ? ['/tasks/background', '/tasks/scheduled'] : [p]
            )
          }
          // v3：导航菜单默认全部关闭，清空历史固定项
          if (version < 3) state.pinnedNavItems = []
          // v5：Work 页更名 Code，路由从 /work 迁到 /code
          if (version < 5) {
            state.pinnedNavItems = state.pinnedNavItems.map((p) => (p === '/work' ? '/code' : p))
          }
        }
        // v6：新增项目树分组/排序偏好，旧状态缺字段，走默认值
        // v7：新增字体/字号/界面缩放偏好，旧状态缺字段，走默认值
        // v8：新增垂直列表导航折叠偏好，旧状态缺字段，走默认值
        // v9：新增提示气泡样式与方向偏好，旧状态缺字段，走默认值
        // v10：新增工作区区域配色偏好，旧状态缺字段，走默认值
        // v11：收件箱从独立分组移入固定区，旧配置补一次（动态区/开关里的残留清掉）
        if (version < 11 && state) {
          if (Array.isArray(state.fixedNavItems) && !state.fixedNavItems.includes('/inbox')) {
            state.fixedNavItems = [...state.fixedNavItems, '/inbox']
          }
          if (Array.isArray(state.dynamicNavItems)) state.dynamicNavItems = state.dynamicNavItems.filter((p) => p !== '/inbox')
          if (Array.isArray(state.pinnedNavItems)) state.pinnedNavItems = state.pinnedNavItems.filter((p) => p !== '/inbox')
        }
        return state as Partial<UIState>
      },
      partialize: (state) => ({
        appName: state.appName,
        assistantName: state.assistantName,
        assistantPersona: state.assistantPersona,
        theme: state.theme,
        accent: state.accent,
        background: state.background,
        regionPalette: state.regionPalette,
        sidebarCollapsed: state.sidebarCollapsed,        secondaryMenuStyle: state.secondaryMenuStyle,
        projectGroupBy: state.projectGroupBy,
        projectSortBy: state.projectSortBy,
        navStyle: state.navStyle,
        navCollapsed: state.navCollapsed,
        tooltipStyle: state.tooltipStyle,
        tooltipSide: state.tooltipSide,
        fixedNavItems: state.fixedNavItems,
        dynamicNavItems: state.dynamicNavItems,
        pinnedNavItems: state.pinnedNavItems,
        dynamicNavLimit: state.dynamicNavLimit,
        railWidth: state.railWidth,
        glass: state.glass,
        fontFamily: state.fontFamily,
        fontSize: state.fontSize,
        uiZoom: state.uiZoom,
      }),
    }
  )
);
