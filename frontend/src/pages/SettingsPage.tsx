import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Settings, Trash2, Monitor, Sun, Moon, ChevronDown, ChevronUp, GripVertical, RotateCcw, Menu, Columns2, PanelLeft, Coins, PanelTop, GalleryVerticalEnd, AlignLeft, Info, Brain, FolderGit2, Palette, Bot, Cpu, Database, Sparkles, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, Tag, Zap, Wrench, Network, ListTodo, CalendarClock, Atom, Boxes, GitBranch, LayoutGrid, Plus, Minus, PenTool } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import AppLayout from '../components/AppLayout'
import { EmbeddedLayoutContext } from '../components/EmbeddedLayoutContext'
import { ACCENT_PRESETS, BACKGROUND_PRESETS, FONT_FAMILY_PRESETS, FONT_SIZE_PRESETS, FONT_SIZE_MIN, FONT_SIZE_MAX, REGION_PALETTES, UI_ZOOM_PRESETS, backgroundPreviewStyle, fontFamilyStack, isRegionPaletteKey, type AccentKey, type BackgroundKey, type RegionPaletteKey } from '../utils/appearance'
import { querySystemFonts, FALLBACK_FONTS } from '../utils/systemFonts'
import { useIsDark } from '../hooks/useIsDark'
import AboutSection from '../components/AboutSection'
import AiSettings from '../components/AiSettings'
import ExportBackupPanel from '../components/ExportBackupPanel'
import DatabaseSettings from '../components/DatabaseSettings'
import CompressionSettings from '../components/CompressionSettings'
import DreamSettings from '../components/DreamSettings'
import WorktreeCleanupSettings from '../components/WorktreeCleanupSettings'
import WorktreeLocationSettings from '../components/WorktreeLocationSettings'
import Select, { type SelectOption } from '../components/Select'
import { useUIStore, type TooltipSidePref, type TooltipStyle } from '../stores/uiStore'
import { settingService } from '../services/settingService'
import { aiProviderService } from '../services/aiProviderService'
import { applyLanguage } from '../i18n'
import { DEFAULT_DYNAMIC_NAV_ITEMS, DEFAULT_FIXED_NAV_ITEMS, SETTINGS_NAV_PATHS, isSettingsNavPath, reorderNavPaths, resolveNavItems, sanitizeNavPaths, type NavItem } from '../utils/navItems'
import { recoverableQueryOptions } from '../utils/queryClient'
import type { IAppSettingsSnapshot } from '../types'
import { Badge, Button, IconButton, Input, PageContainer, Slider, Switch, Textarea, SurfaceButton, WorkbenchColumn } from '../components/ui'

type Theme = 'light' | 'dark' | 'system'
type SettingsSection = 'app' | 'appearance' | 'navigation' | 'models' | 'ai' | 'database' | 'trash' | 'workspace' | 'cost' | 'memory' | 'about'
  | 'page-tags' | 'page-agents' | 'page-skills' | 'page-tools' | 'page-knowledge-base' | 'page-graph'
  | 'page-tasks-background' | 'page-tasks-scheduled' | 'page-memories' | 'page-models' | 'page-foundry-local'
  | 'page-workflows' | 'page-components' | 'page-whiteboard'

/** 功能管理组的功能页懒加载：嵌入设置右侧渲染，保留设置菜单 */
const LazyTagsPage = lazy(() => import('./TagsPage'))
const LazyAgentsPage = lazy(() => import('./AgentsPage'))
const LazySkillsPage = lazy(() => import('./SkillsPage'))
const LazyToolsPage = lazy(() => import('./ToolsPage'))
const LazyKnowledgeBasePage = lazy(() => import('./KnowledgeBasePage'))
const LazyGraphPage = lazy(() => import('./GraphPage'))
const LazyTasksPage = lazy(() => import('./TasksPage'))
const LazyMemoriesPage = lazy(() => import('./MemoriesPage'))
const LazyModelsPage = lazy(() => import('./ModelsPage'))
const LazyFoundryLocalPage = lazy(() => import('./FoundryLocalPage'))
const LazyWorkflowsPage = lazy(() => import('./WorkflowsPage'))
const LazyComponentsPage = lazy(() => import('./ComponentsPage'))
const LazyWhiteboardPage = lazy(() => import('./WhiteboardPage'))

const settingsSections = [
  { key: 'app', group: 'general', labelKey: 'sections.app', descKey: 'sections.appDesc', icon: Settings },
  { key: 'appearance', group: 'general', labelKey: 'sections.appearance', descKey: 'sections.appearanceDesc', icon: Palette, beta: true },
  { key: 'navigation', group: 'general', labelKey: 'sections.navigation', descKey: 'sections.navigationDesc', icon: Menu },
  { key: 'models', group: 'ai', labelKey: 'sections.models', descKey: 'sections.modelsDesc', icon: Cpu },
  { key: 'ai', group: 'ai', labelKey: 'sections.ai', descKey: 'sections.aiDesc', icon: Bot },
  { key: 'cost', group: 'ai', labelKey: 'sections.cost', descKey: 'sections.costDesc', icon: Coins },
  { key: 'memory', group: 'ai', labelKey: 'sections.memory', descKey: 'sections.memoryDesc', icon: Brain },
  { key: 'database', group: 'data', labelKey: 'sections.database', descKey: 'sections.databaseDesc', icon: Database },
  { key: 'trash', group: 'data', labelKey: 'sections.trash', descKey: 'sections.trashDesc', icon: Trash2 },
  { key: 'workspace', group: 'data', labelKey: 'sections.workspace', descKey: 'sections.workspaceDesc', icon: FolderGit2 },
  { key: 'about', group: 'about', labelKey: 'sections.about', descKey: 'sections.aboutDesc', icon: Info },
  { key: 'page-tags', group: 'pages', labelKey: 'nav:tags', icon: Tag },
  { key: 'page-agents', group: 'pages', labelKey: 'nav:agents', icon: Bot },
  { key: 'page-skills', group: 'pages', labelKey: 'nav:skills', icon: Zap },
  { key: 'page-tools', group: 'pages', labelKey: 'nav:tools', icon: Wrench },
  { key: 'page-knowledge-base', group: 'pages', labelKey: 'nav:knowledgeBase', icon: Database },
  { key: 'page-graph', group: 'pages', labelKey: 'nav:graph', icon: Network },
  { key: 'page-tasks-background', group: 'pages', labelKey: 'nav:tasksBackground', icon: ListTodo },
  { key: 'page-tasks-scheduled', group: 'pages', labelKey: 'nav:tasksScheduled', icon: CalendarClock },
  { key: 'page-memories', group: 'pages', labelKey: 'nav:memories', icon: Atom },
  { key: 'page-models', group: 'pages', labelKey: 'nav:models', icon: Cpu },
  { key: 'page-foundry-local', group: 'pages', labelKey: 'nav:foundryLocal', icon: Boxes, beta: true },
  { key: 'page-workflows', group: 'pages', labelKey: 'nav:workflows', icon: GitBranch },
  { key: 'page-components', group: 'pages', labelKey: 'nav:components', icon: LayoutGrid },
  { key: 'page-whiteboard', group: 'pages', labelKey: 'nav:whiteboard', icon: PenTool },
] satisfies { key: SettingsSection; group: 'general' | 'ai' | 'data' | 'pages' | 'about'; labelKey: string; descKey?: string; icon: typeof Settings; beta?: boolean }[]

/** 设置导航分组：常用在前；「关于」作为末组随滚动 */
const SETTINGS_GROUPS = [
  { key: 'general', labelKey: 'groups.general' },
  { key: 'ai', labelKey: 'groups.ai' },
  { key: 'data', labelKey: 'groups.data' },
  { key: 'pages', labelKey: 'groups.pages' },
  { key: 'about', labelKey: 'groups.about' },
] satisfies { key: 'general' | 'ai' | 'data' | 'pages' | 'about'; labelKey: string }[]

const themeOptions = [
  { key: 'system' as Theme, labelKey: 'appearance.themeSystem', descKey: 'appearance.themeSystemDesc', icon: Monitor },
  { key: 'light' as Theme, labelKey: 'appearance.themeLight', descKey: 'appearance.themeLightDesc', icon: Sun },
  { key: 'dark' as Theme, labelKey: 'appearance.themeDark', descKey: 'appearance.themeDarkDesc', icon: Moon },
]

type SecondaryMenuStyle = 'flat' | 'collapsed'

const menuStyleOptions = [
  { key: 'flat' as SecondaryMenuStyle, labelKey: 'navigation.menuStyleFlat', descKey: 'navigation.menuStyleFlatDesc', icon: Columns2 },
  { key: 'collapsed' as SecondaryMenuStyle, labelKey: 'navigation.menuStyleTree', descKey: 'navigation.menuStyleTreeDesc', icon: PanelLeft },
]

type NavStyle = 'top' | 'vertical' | 'verticalList'

const navStyleOptions = [
  { key: 'top' as NavStyle, labelKey: 'navigation.navStyleTop', descKey: 'navigation.navStyleTopDesc', icon: PanelTop },
  { key: 'vertical' as NavStyle, labelKey: 'navigation.navStyleVertical', descKey: 'navigation.navStyleVerticalDesc', icon: GalleryVerticalEnd },
  { key: 'verticalList' as NavStyle, labelKey: 'navigation.navStyleVerticalList', descKey: 'navigation.navStyleVerticalListDesc', icon: AlignLeft },
]

/** 悬停提示气泡的样式与方向选项（设置里可切换） */
const tooltipStyleOptions = [
  { key: 'card' as TooltipStyle, labelKey: 'appearance.tooltipStyleCard', descKey: 'appearance.tooltipStyleCardDesc' },
  { key: 'solid' as TooltipStyle, labelKey: 'appearance.tooltipStyleSolid', descKey: 'appearance.tooltipStyleSolidDesc' },
  { key: 'outline' as TooltipStyle, labelKey: 'appearance.tooltipStyleOutline', descKey: 'appearance.tooltipStyleOutlineDesc' },
]

const tooltipSideOptions = [
  { key: 'auto' as TooltipSidePref, labelKey: 'appearance.tooltipSideAuto', icon: Sparkles },
  { key: 'top' as TooltipSidePref, labelKey: 'appearance.tooltipSideTop', icon: ArrowUp },
  { key: 'bottom' as TooltipSidePref, labelKey: 'appearance.tooltipSideBottom', icon: ArrowDown },
  { key: 'left' as TooltipSidePref, labelKey: 'appearance.tooltipSideLeft', icon: ArrowLeft },
  { key: 'right' as TooltipSidePref, labelKey: 'appearance.tooltipSideRight', icon: ArrowRight },
]

/** 设置页里的小气泡预览：只保留形状与配色，不参与定位 */
const tooltipPreviewStyles: Record<TooltipStyle, string> = {
  card: 'rounded-md border border-gray-200/80 bg-white text-gray-700 shadow-sm dark:border-white/[0.08] dark:bg-gray-800 dark:text-gray-100',
  solid: 'rounded bg-gray-900 text-white dark:bg-gray-100 dark:text-gray-900',
  outline: 'rounded border border-gray-300/80 bg-[var(--region-card-solid)] text-gray-600 dark:border-white/15 dark:text-gray-200',
}

/** 正文字号预设 → 文案 key（避免用数字做 i18n key） */

/** 语言选项：名称用各自语言书写（中/English），与主题卡片同一套视觉 */
const languageOptions = [
  { key: 'zh' as const, labelKey: 'common:languageZh', descKey: 'language.zhDesc', badge: '中' },
  { key: 'en' as const, labelKey: 'common:languageEn', descKey: 'language.enDesc', badge: 'EN' },
]
export default function SettingsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { t } = useTranslation('settings')
  const [activeSection, setActiveSection] = useState<SettingsSection>('app')
  const appName = useUIStore((state) => state.appName)
  const assistantName = useUIStore((state) => state.assistantName)
  const assistantPersona = useUIStore((state) => state.assistantPersona)
  const theme = useUIStore((state) => state.theme)
  const secondaryMenuStyle = useUIStore((state) => state.secondaryMenuStyle)
  const navStyle = useUIStore((state) => state.navStyle)
  const pinnedNavItems = useUIStore((state) => state.pinnedNavItems)
  const fixedNavItems = useUIStore((state) => state.fixedNavItems)
  const dynamicNavItems = useUIStore((state) => state.dynamicNavItems)
  const setAppName = useUIStore((state) => state.setAppName)
  const setAssistantName = useUIStore((state) => state.setAssistantName)
  const setAssistantPersona = useUIStore((state) => state.setAssistantPersona)
  const setTheme = useUIStore((state) => state.setTheme)
  const setAccent = useUIStore((state) => state.setAccent)
  const setBackground = useUIStore((state) => state.setBackground)
  const regionPalette = useUIStore((state) => state.regionPalette)
  const setRegionPalette = useUIStore((state) => state.setRegionPalette)
  const setGlass = useUIStore((state) => state.setGlass)
  const fontFamily = useUIStore((state) => state.fontFamily)
  const fontSize = useUIStore((state) => state.fontSize)
  const uiZoom = useUIStore((state) => state.uiZoom)
  const setFontFamily = useUIStore((state) => state.setFontFamily)
  const setFontSize = useUIStore((state) => state.setFontSize)
  const setUiZoom = useUIStore((state) => state.setUiZoom)
  const setSecondaryMenuStyle = useUIStore((state) => state.setSecondaryMenuStyle)
  const setNavStyle = useUIStore((state) => state.setNavStyle)
  const setPinnedNavItems = useUIStore((state) => state.setPinnedNavItems)
  const setFixedNavItems = useUIStore((state) => state.setFixedNavItems)
  const setDynamicNavItems = useUIStore((state) => state.setDynamicNavItems)
  const dynamicNavLimit = useUIStore((state) => state.dynamicNavLimit)
  const setDynamicNavLimit = useUIStore((state) => state.setDynamicNavLimit)

  const { data: snapshot } = useQuery({
    queryKey: ['settings'],
    queryFn: settingService.getSnapshot,
    ...recoverableQueryOptions,
  })

  const { data: providers = [] } = useQuery({
    queryKey: ['aiProviders'],
    queryFn: aiProviderService.getAll,
    ...recoverableQueryOptions,
  })

  const allModels = providers.flatMap((p) => p.models)

  const setSetting = useMutation({
    mutationFn: settingService.set,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['settings'] })
    },
  })

  // 服务端快照只在首次加载时灌入本地 store；否则保存后的旧快照会把刚改的值覆盖回去
  const hydrated = useRef(false)
  useEffect(() => {
    if (!snapshot || hydrated.current) return
    hydrated.current = true
    setAppName(snapshot.appName)
    setAssistantName(snapshot.assistantName)
    setAssistantPersona(snapshot.assistantPersona)
    setTheme(snapshot.theme as Theme)
    const accent = snapshot.themeAccent
    if (accent && ACCENT_PRESETS.some((p) => p.key === accent)) setAccent(accent as AccentKey)
    const background = snapshot.background
    if (background && BACKGROUND_PRESETS.some((p) => p.key === background)) setBackground(background as BackgroundKey)
    if (isRegionPaletteKey(snapshot.regionPalette)) setRegionPalette(snapshot.regionPalette)
    setGlass(snapshot.glassEffect !== 'false')
    // 字体值兼容预设 key 与自定义字体名（任意非空字符串）
    if (snapshot.fontFamily?.trim()) setFontFamily(snapshot.fontFamily.trim())
    const size = Number.parseInt(snapshot.fontSize ?? '', 10)
    if (Number.isFinite(size)) setFontSize(size)
    const zoom = Number.parseInt(snapshot.uiZoom ?? '', 10)
    if (Number.isFinite(zoom)) setUiZoom(zoom)
    if (snapshot.secondaryMenuStyle === 'flat' || snapshot.secondaryMenuStyle === 'collapsed')
      setSecondaryMenuStyle(snapshot.secondaryMenuStyle)
    if (snapshot.navStyle === 'top' || snapshot.navStyle === 'vertical' || snapshot.navStyle === 'verticalList')
      setNavStyle(snapshot.navStyle)
    try {
      const items = JSON.parse(snapshot.pinnedNavItems)
      if (Array.isArray(items) && items.length > 0) setPinnedNavItems(sanitizeNavPaths(items))
    } catch { /* keep current value if parse fails */ }
    // 固定区/动态区：键不存在（旧后端）时保留 store 默认值，空数组是用户的合法选择
    const zones: [string | undefined, (items: string[]) => void][] = [
      [snapshot.fixedNavItems, setFixedNavItems],
      [snapshot.dynamicNavItems, setDynamicNavItems],
    ]
    for (const [raw, apply] of zones) {
      if (!raw) continue
      try {
        const items = JSON.parse(raw)
        if (Array.isArray(items)) apply(sanitizeNavPaths(items))
      } catch { /* keep current value if parse fails */ }
    }
    const limit = Number.parseInt(snapshot.dynamicNavLimit ?? '', 10)
    if (Number.isFinite(limit)) setDynamicNavLimit(Math.max(0, Math.min(20, limit)))
  }, [snapshot, setAppName, setAssistantName, setAssistantPersona, setTheme, setAccent, setBackground, setRegionPalette, setGlass, setFontFamily, setFontSize, setUiZoom, setSecondaryMenuStyle, setNavStyle, setPinnedNavItems, setFixedNavItems, setDynamicNavItems, setDynamicNavLimit])

  const handleAppNameChange = (value: string) => {
    setAppName(value)
  }

  const handleAppNameSave = () => {
    setSetting.mutate({ key: 'AppName', value: appName })
  }

  const handleAssistantNameChange = (value: string) => {
    setAssistantName(value)
  }

  const handleAssistantNameSave = () => {
    setSetting.mutate({ key: 'AssistantName', value: assistantName })
  }

  const handleAssistantPersonaChange = (value: string) => {
    setAssistantPersona(value)
  }

  const handleAssistantPersonaSave = () => {
    setSetting.mutate({ key: 'AssistantPersona', value: assistantPersona })
  }

  const handleThemeChange = (value: Theme) => {
    setTheme(value)
    setSetting.mutate({ key: 'Theme', value })
  }

  // 主题配色：立即换全软件强调色（CSS 变量覆盖），同时落库
  const handleAccentChange = (value: AccentKey) => {
    setAccent(value)
    setSetting.mutate({ key: 'ThemeAccent', value })
  }

  // 画布背景：立即更换，同时落库
  const handleBackgroundChange = (value: BackgroundKey) => {
    setBackground(value)
    setSetting.mutate({ key: 'Background', value })
  }

  // 区域配色：按布局区域着色（导航 / 次级栏 / 列表 / 内容 / 卡片），跟随明暗
  const handleRegionPaletteChange = (value: RegionPaletteKey) => {
    setRegionPalette(value)
    setSetting.mutate({ key: 'RegionPalette', value })
  }

  // 毛玻璃（亚克力）材质：立即开关，同时落库
  const handleGlassChange = (value: boolean) => {
    setGlass(value)
    setSetting.mutate({ key: 'GlassEffect', value: value ? 'true' : 'false' })
  }

  // 界面字体：立即切换，同时落库
  const handleFontFamilyChange = (value: string) => {
    setFontFamily(value)
    setSetting.mutate({ key: 'FontFamily', value })
  }

  // 正文字号：立即生效，同时落库
  const handleFontSizeChange = (value: number) => {
    setFontSize(value)
    setSetting.mutate({ key: 'FontSize', value: String(value) })
  }

  // 界面缩放：立即生效，同时落库
  const handleUiZoomChange = (value: number) => {
    setUiZoom(value)
    setSetting.mutate({ key: 'UiZoom', value: String(value) })
  }

  // 语言：界面立即切换，同时落库（前端请求头 Accept-Language 与后台任务都读它）
  const handleLanguageChange = (value: 'zh' | 'en') => {
    void applyLanguage(value)
    setSetting.mutate({ key: 'Language', value })
  }

  const handleMenuStyleChange = (value: SecondaryMenuStyle) => {
    setSecondaryMenuStyle(value)
    setSetting.mutate({ key: 'SecondaryMenuStyle', value })
  }

  const handleNavStyleChange = (value: NavStyle) => {
    setNavStyle(value)
    setSetting.mutate({ key: 'NavStyle', value })
  }

  const handlePinnedNavItemsChange = (items: string[]) => {
    setPinnedNavItems(items)
    setSetting.mutate({ key: 'PinnedNavItems', value: JSON.stringify(items) })
  }

  const handleFixedNavItemsChange = (items: string[]) => {
    setFixedNavItems(items)
    setSetting.mutate({ key: 'FixedNavItems', value: JSON.stringify(items) })
  }

  const handleDynamicNavItemsChange = (items: string[]) => {
    setDynamicNavItems(items)
    setSetting.mutate({ key: 'DynamicNavItems', value: JSON.stringify(items) })
  }

  // 动态区显示上限：立即生效，同时落库（0 表示不限）
  const handleDynamicNavLimitChange = (value: number) => {
    const limit = Math.max(0, Math.min(20, Number.isFinite(value) ? value : 0))
    setDynamicNavLimit(limit)
    setSetting.mutate({ key: 'DynamicNavLimit', value: String(limit) })
  }

  /** 恢复默认分区：固定区回到内置 6 项，动态区拿回其余全部入口并全部关闭 */
  const handleResetNavZones = () => {
    handleFixedNavItemsChange(DEFAULT_FIXED_NAV_ITEMS)
    handleDynamicNavItemsChange(DEFAULT_DYNAMIC_NAV_ITEMS)
    handlePinnedNavItemsChange([])
  }

  const renderNavItem = (item: (typeof settingsSections)[number]) => {
    const Icon = item.icon
    const isActive = activeSection === item.key
    return (
      <SurfaceButton
        key={item.key}
        type="button"
        variant="row"
        selected={isActive}
        onClick={() => setActiveSection(item.key)}
        aria-current={isActive ? 'page' : undefined}
        title={item.descKey ? t(item.descKey) : undefined}
        className={`flex items-center gap-2 px-2.5 py-1.5 text-[13px] font-medium ${
          isActive ? 'text-blue-600 dark:text-blue-300' : 'text-gray-600 dark:text-gray-300'
        }`}
      >
        <Icon size={14} className={`shrink-0 ${isActive ? '' : 'text-gray-400 dark:text-gray-500'}`} />
        <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
        {item.beta && <Badge tone="amber" size="sm" uppercase>{t('sections.beta')}</Badge>}
      </SurfaceButton>
    )
  }

  /** 功能管理组：原动态区入口，点击在右侧嵌入加载对应功能页 */
  const isPageSection = activeSection.startsWith('page-')

  return (
    <AppLayout
      showSidebar={false}
      mainContent={
        <PageContainer variant="fill" className="settings-workspace">
          {isPageSection ? (
            <div key={activeSection} className="flex min-h-0 min-w-0 flex-1">
              <EmbeddedLayoutContext.Provider value={true}>
                <Suspense fallback={<div className="flex flex-1 items-center justify-center text-sm text-gray-400">{t('common:loading')}</div>}>
                  {activeSection === 'page-tags' && <LazyTagsPage />}
                  {activeSection === 'page-agents' && <LazyAgentsPage />}
                  {activeSection === 'page-skills' && <LazySkillsPage />}
                  {activeSection === 'page-tools' && <LazyToolsPage />}
                  {activeSection === 'page-knowledge-base' && <LazyKnowledgeBasePage />}
                  {activeSection === 'page-graph' && <LazyGraphPage />}
                  {activeSection === 'page-tasks-background' && <LazyTasksPage mode="background" />}
                  {activeSection === 'page-tasks-scheduled' && <LazyTasksPage mode="scheduled" />}
                  {activeSection === 'page-memories' && <LazyMemoriesPage />}
                  {activeSection === 'page-models' && <LazyModelsPage />}
                  {activeSection === 'page-foundry-local' && <LazyFoundryLocalPage />}
                  {activeSection === 'page-workflows' && <LazyWorkflowsPage />}
                  {activeSection === 'page-components' && <LazyComponentsPage />}
                  {activeSection === 'page-whiteboard' && <LazyWhiteboardPage />}
                </Suspense>
              </EmbeddedLayoutContext.Provider>
            </div>
          ) : (
          // 分区内容独立滚动；不再套外层卡片，分区自己的分组卡就是表面层级
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
            <div key={activeSection} className="animate-section mx-auto w-full max-w-4xl px-6 py-6 sm:px-8 sm:py-8">
              {activeSection === 'app' && <AppSettingsSection
                appName={appName}
                assistantName={assistantName}
                assistantPersona={assistantPersona}
                snapshot={snapshot}
                onAppNameChange={handleAppNameChange}
                onAppNameSave={handleAppNameSave}
                onAssistantNameChange={handleAssistantNameChange}
                onAssistantNameSave={handleAssistantNameSave}
                onAssistantPersonaChange={handleAssistantPersonaChange}
                onAssistantPersonaSave={handleAssistantPersonaSave}
                onLanguageChange={handleLanguageChange}
                onSettingChange={(key, value) => setSetting.mutate({ key, value })}
              />}

              {activeSection === 'appearance' && <AppearanceSettingsSection
                theme={theme}
                snapshot={snapshot}
                fontFamily={fontFamily}
                fontSize={fontSize}
                uiZoom={uiZoom}
                onThemeChange={handleThemeChange}
                onAccentChange={handleAccentChange}
                onBackgroundChange={handleBackgroundChange}
                regionPalette={regionPalette}
                onRegionPaletteChange={handleRegionPaletteChange}
                onGlassChange={handleGlassChange}
                onFontFamilyChange={handleFontFamilyChange}
                onFontSizeChange={handleFontSizeChange}
                onUiZoomChange={handleUiZoomChange}
              />}

              {activeSection === 'navigation' && <NavigationSettingsSection
                fixedNavItems={fixedNavItems}
                dynamicNavItems={dynamicNavItems}
                pinnedNavItems={pinnedNavItems}
                setFixedNavItems={handleFixedNavItemsChange}
                setDynamicNavItems={handleDynamicNavItemsChange}
                dynamicNavLimit={dynamicNavLimit}
                onDynamicNavLimitChange={handleDynamicNavLimitChange}
                setPinnedNavItems={handlePinnedNavItemsChange}
                navStyle={navStyle}
                secondaryMenuStyle={secondaryMenuStyle}
                onNavStyleChange={handleNavStyleChange}
                onMenuStyleChange={handleMenuStyleChange}
                onResetNav={handleResetNavZones}
              />}

              {activeSection === 'models' && <DefaultModelsSection
                snapshot={snapshot}
                models={allModels}
                onSettingChange={(key, value) => setSetting.mutate({ key, value })}
                onNavigate={navigate}
              />}

              {activeSection === 'database' && (
                <section className="space-y-8">
                  <DatabaseSettings />
                  <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
                    <ExportBackupPanel />
                  </div>
                </section>
              )}

              {activeSection === 'ai' && <AiSettings />}

              {activeSection === 'cost' && <CompressionSettings />}
              {activeSection === 'memory' && <DreamSettings />}

              {activeSection === 'trash' && <TrashSection onNavigate={navigate} />}

              {activeSection === 'workspace' && (
                <section className="space-y-8">
                  <WorktreeLocationSettings />
                  <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
                    <WorktreeCleanupSettings />
                  </div>
                </section>
              )}

              {activeSection === 'about' && <AboutSection appName={appName} />}
            </div>
          </div>
          )}
        </PageContainer>
      }
    >
          <WorkbenchColumn
            role="secondary"
            resizable
            storageKey="settings-nav"
            title={t('page.title')}
            icon={<Settings size={13} className="text-gray-400 dark:text-gray-500" />}
          >
            <nav className="space-y-3 pb-1">
              {SETTINGS_GROUPS.map((group) => (
                <div key={group.key}>
                  <div className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-wider text-gray-400 dark:text-gray-500">
                    {t(group.labelKey)}
                  </div>
                  <div className="space-y-0.5">
                    {group.key === 'pages'
                      ? settingsSections.filter((item) => item.group === 'pages').map(renderNavItem)
                      : settingsSections.filter((item) => item.group === group.key).map(renderNavItem)}
                  </div>
                </div>
              ))}
            </nav>
          </WorkbenchColumn>
    </AppLayout>
  )
}

/* ─── App Settings Section ─── */

function AppSettingsSection({
  appName,
  assistantName,
  assistantPersona,
  snapshot,
  onAppNameChange,
  onAppNameSave,
  onAssistantNameChange,
  onAssistantNameSave,
  onAssistantPersonaChange,
  onAssistantPersonaSave,
  onLanguageChange,
  onSettingChange,
}: {
  appName: string
  assistantName: string
  assistantPersona: string
  snapshot: IAppSettingsSnapshot | undefined
  onAppNameChange: (v: string) => void
  onAppNameSave: () => void
  onAssistantNameChange: (v: string) => void
  onAssistantNameSave: () => void
  onAssistantPersonaChange: (v: string) => void
  onAssistantPersonaSave: () => void
  onLanguageChange: (v: 'zh' | 'en') => void
  onSettingChange: (key: string, value: string) => void
}) {
  const { t } = useTranslation('settings')
  const language: 'zh' | 'en' = snapshot?.language === 'en' ? 'en' : 'zh'
  return (
    <div className="space-y-8">
      {/* Display Name */}
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{t('app.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('app.subtitle')}</p>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <section className="rounded-xl border border-gray-200 bg-[var(--region-card-soft)] p-4 dark:border-white/10 ">
          <label htmlFor="settings-app-name" className="block text-sm font-medium text-gray-800 dark:text-gray-200">{t('app.displayName')}</label>
          <div className="mt-3 flex items-center gap-2">
            <Input tone="blue" size="lg" glass={false}
              id="settings-app-name"
              type="text"
              value={appName}
              onChange={(e) => onAppNameChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onAppNameSave()}
              className="flex-1 dark:border-white/10 dark:text-gray-100"
              placeholder={t('app.displayNamePlaceholder')}
            />
            <Button variant="primary" tone="blue" className="shrink-0 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 active:scale-[0.98]" onClick={onAppNameSave}>
              {t('common:save')}
            </Button>
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('app.displayNameHint')}</p>
        </section>

        <section className="rounded-xl border border-gray-200 bg-[var(--region-card-soft)] p-4 dark:border-white/10 ">
          <label htmlFor="settings-assistant-name" className="block text-sm font-medium text-gray-800 dark:text-gray-200">{t('app.assistantName')}</label>
          <div className="mt-3 flex items-center gap-2">
            <Input tone="blue" size="lg" glass={false}
              id="settings-assistant-name"
              type="text"
              value={assistantName}
              onChange={(e) => onAssistantNameChange(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && onAssistantNameSave()}
              className="flex-1 dark:border-white/10 dark:text-gray-100"
              placeholder={t('app.assistantNamePlaceholder')}
            />
            <Button variant="primary" tone="blue" className="shrink-0 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 active:scale-[0.98]" onClick={onAssistantNameSave}>
              {t('common:save')}
            </Button>
          </div>
          <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">{t('app.assistantNameHint')}</p>
        </section>
      </div>

      <section className="rounded-xl border border-gray-200 bg-[var(--region-card-soft)] p-4 dark:border-white/10 ">
        <label htmlFor="settings-assistant-persona" className="block text-sm font-medium text-gray-800 dark:text-gray-200">{t('app.persona')}</label>
        <Textarea tone="blue" size="lg" glass={false}
          id="settings-assistant-persona"
          value={assistantPersona}
          onChange={(e) => onAssistantPersonaChange(e.target.value)}
          rows={4}
          className="mt-3 w-full dark:border-white/10 dark:text-gray-100"
          placeholder={t('app.personaPlaceholder')}
        />
        <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex-1 text-xs text-gray-500 dark:text-gray-400">{t('app.personaHint')}</p>
          <Button variant="primary" tone="blue" size="sm" className="shrink-0 self-end rounded-xl bg-blue-600 px-4 py-2 text-xs font-medium text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 active:scale-[0.98] sm:self-auto" onClick={onAssistantPersonaSave}>
            {t('common:save')}
          </Button>
        </div>
      </section>

      {/* Language Selector */}
      <div className="space-y-3">
        <div>
          <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('settings:language.title')}</label>
          <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{t('settings:language.desc')}</p>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {languageOptions.map((opt) => {
            const isActive = language === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                type="button"
                aria-pressed={isActive}
                onClick={() => onLanguageChange(opt.key)}
                className={`group flex items-center gap-3 rounded-xl border px-4 py-3.5 text-left transition-colors ${ isActive ? 'border-blue-500 bg-blue-50 dark:border-blue-400/60 dark:bg-blue-500/10' : 'border-gray-200 bg-[var(--region-card-soft)] hover:border-blue-300 hover:bg-blue-50 dark:border-white/10 dark:hover:border-blue-400/40 dark:hover:bg-blue-500/[0.06]' }`}
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-[13px] font-semibold ${
                  isActive
                    ? 'bg-blue-600 text-white'
                    : 'bg-white text-gray-600 ring-1 ring-gray-200 group-hover:text-gray-800 dark:bg-white/[0.08] dark:text-gray-300 dark:ring-white/10 dark:group-hover:text-white'
                }`}>
                  {opt.badge}
                </div>
                <div className="min-w-0 flex-1">
                  <div className={`text-sm font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-800 dark:text-gray-200'}`}>
                    {t(opt.labelKey)}
                  </div>
                  <div className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">{t(opt.descKey)}</div>
                </div>
                {isActive && <span className="shrink-0 text-xs font-medium text-blue-600 dark:text-blue-300">{t('app.current')}</span>}
              </SurfaceButton>
            )
          })}
        </div>
        <p className="text-[11px] text-gray-400 dark:text-gray-500">{t('common:languageHint')}</p>
      </div>

      {/* Close To Tray */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('app.trayTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('app.traySubtitle')}</p>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] p-4 dark:border-white/[0.06] ">
          <div className="flex-1">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('app.closeToTray')}</label>
            <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
              {t('app.closeToTrayHint')}
            </p>
          </div>
          <Switch
            checked={snapshot?.closeToTray !== 'false'}
            onChange={(value) => onSettingChange('CloseToTray', value ? 'true' : 'false')}
            label={t('app.closeToTray')}
          />
        </div>
      </div>
    </div>
  )
}

/* ─── Appearance Settings Section ─── */

function AppearanceSettingsSection({
  theme,
  snapshot,
  fontFamily,
  fontSize,
  uiZoom,
  onThemeChange,
  onAccentChange,
  onBackgroundChange,
  regionPalette,
  onRegionPaletteChange,
  onGlassChange,
  onFontFamilyChange,
  onFontSizeChange,
  onUiZoomChange,
}: {
  theme: Theme
  snapshot: IAppSettingsSnapshot | undefined
  fontFamily: string
  fontSize: number
  uiZoom: number
  onThemeChange: (v: Theme) => void
  onAccentChange: (v: 'blue' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose') => void
  onBackgroundChange: (v: BackgroundKey) => void
  regionPalette: RegionPaletteKey
  onRegionPaletteChange: (v: RegionPaletteKey) => void
  onGlassChange: (v: boolean) => void
  onFontFamilyChange: (v: string) => void
  onFontSizeChange: (v: number) => void
  onUiZoomChange: (v: number) => void
}) {
  const { t } = useTranslation('settings')
  const isDark = useIsDark()
  const glass = useUIStore((state) => state.glass)
  const tooltipStyle = useUIStore((state) => state.tooltipStyle)
  const tooltipSide = useUIStore((state) => state.tooltipSide)
  const setTooltipStyle = useUIStore((state) => state.setTooltipStyle)
  const setTooltipSide = useUIStore((state) => state.setTooltipSide)
  const accent: 'blue' | 'violet' | 'cyan' | 'emerald' | 'amber' | 'rose' =
    (snapshot?.themeAccent as 'blue') ?? 'blue'
  const background: 'solid' | 'palette' | 'dawn' | 'dusk' | 'grid' | 'dots' | 'aurora' =
    (snapshot?.background as 'solid') ?? 'solid'

  // 系统字体枚举：Local Font Access API 可用时列全量，否则回退常见字体表
  const [systemFonts, setSystemFonts] = useState<string[]>(FALLBACK_FONTS)
  useEffect(() => {
    let alive = true
    void querySystemFonts().then((fonts) => { if (alive) setSystemFonts(fonts) })
    return () => { alive = false }
  }, [])

  const isPresetFont = FONT_FAMILY_PRESETS.some((p) => p.key === fontFamily)
  const fontOptions = useMemo<SelectOption[]>(() => {
    const presets: SelectOption[] = FONT_FAMILY_PRESETS.map((p) => ({
      value: p.key,
      label: t(`appearance.fontFamily.${p.key}`),
      description: t(`appearance.fontFamilyDesc.${p.key}`),
      group: t('appearance.fontPresetGroup'),
    }))
    const systems: SelectOption[] = systemFonts.map((f) => ({ value: f, label: f, group: t('appearance.fontSystemGroup') }))
    // 自定义字体名不在枚举里时补一项，保证触发器能显示当前值
    if (fontFamily && !isPresetFont && !systemFonts.includes(fontFamily)) {
      systems.unshift({ value: fontFamily, label: fontFamily, group: t('appearance.fontSystemGroup') })
    }
    return [...presets, ...systems]
  }, [systemFonts, fontFamily, isPresetFont, t])

  const applyCustomFont = (raw: string) => {
    const name = raw.trim().replace(/["\\]/g, '')
    if (name && name !== fontFamily) onFontFamilyChange(name)
  }
  // 字号防抖：拖动时只移动滑块本地预览，停顿 250ms 后才全局应用并落库——
  // 否则整个界面随拖动实时缩放，布局位移会让滑块偏离光标
  const [sizeDraft, setSizeDraft] = useState<number | null>(null)
  const [sizeEdit, setSizeEdit] = useState<{ base: number; text: string } | null>(null)
  const sizeTimer = useRef<number | undefined>(undefined)
  const onFontSizeChangeRef = useRef(onFontSizeChange)
  useEffect(() => { onFontSizeChangeRef.current = onFontSizeChange }, [onFontSizeChange])
  useEffect(() => () => window.clearTimeout(sizeTimer.current), [])

  const displaySize = sizeDraft ?? fontSize
  const clampSize = (v: number) => Math.min(FONT_SIZE_MAX, Math.max(FONT_SIZE_MIN, v))
  const commitSize = (v: number) => {
    window.clearTimeout(sizeTimer.current)
    setSizeDraft(null)
    setSizeEdit(null)
    const clamped = clampSize(v)
    if (clamped !== fontSize) onFontSizeChangeRef.current(clamped)
  }
  const scheduleSize = (v: number) => {
    setSizeDraft(v)
    window.clearTimeout(sizeTimer.current)
    sizeTimer.current = window.setTimeout(() => {
      setSizeDraft(null)
      const clamped = clampSize(v)
      if (clamped !== fontSize) onFontSizeChangeRef.current(clamped)
    }, 250)
  }
  const sizeText = sizeEdit && sizeEdit.base === fontSize ? sizeEdit.text : String(displaySize)
  const applySizeText = (raw: string) => {
    const n = Number.parseInt(raw, 10)
    if (Number.isFinite(n)) commitSize(n)
    else setSizeEdit(null)
  }
  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{t('appearance.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('appearance.subtitle')}</p>
      </div>

      {/* Theme Selector */}
      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('appearance.theme')}</label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {themeOptions.map((opt) => {
            const Icon = opt.icon
            const isActive = theme === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                onClick={() => onThemeChange(opt.key)}
                className={`group relative flex flex-col items-center gap-2 rounded-xl border px-4 py-4 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <div className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${ isActive ? 'bg-blue-500 text-white' : 'bg-[var(--region-card-soft)] text-gray-500 group-hover:bg-gray-200 dark:text-gray-400' }`}>
                  <Icon size={18} />
                </div>
                <div className="text-center">
                  <div className={`text-sm font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-700 dark:text-gray-300'}`}>
                    {t(opt.labelKey)}
                  </div>
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">{t(opt.descKey)}</div>
                </div>
                {isActive && (
                  <div className="absolute -top-px -right-px rounded-bl-lg rounded-tr-[10px] bg-blue-500 px-2 py-0.5 text-[10px] font-medium text-white">
                    {t('app.current')}
                  </div>
                )}
              </SurfaceButton>
            )
          })}
        </div>
      </div>

      {/* 主题配色 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.accentTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.accentSubtitle')}</p>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-6">
          {ACCENT_PRESETS.map((preset) => {
            const isActive = accent === preset.key
            return (
              <SurfaceButton
                key={preset.key}
                onClick={() => onAccentChange(preset.key)}
                className={`group flex flex-col items-center gap-2 rounded-xl border px-3 py-3.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <span
                  className="h-8 w-8 rounded-full shadow-sm ring-1 ring-black/[0.06] dark:ring-white/10"
                  style={{ backgroundImage: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]})` }}
                />
                <span className={`text-xs font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-600 dark:text-gray-300'}`}>
                  {t(`appearance.accent.${preset.key}`)}
                </span>
              </SurfaceButton>
            )
          })}
        </div>
      </div>

      {/* 区域配色 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.regionTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.regionSubtitle')}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {REGION_PALETTES.map((preset) => {
            const isActive = regionPalette === preset.key
            const colors = isDark ? preset.dark : preset.light
            return (
              <SurfaceButton
                key={preset.key}
                onClick={() => onRegionPaletteChange(preset.key)}
                className={`group flex flex-col gap-2 rounded-xl border p-1.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 dark:border-blue-400/60'
                    : 'border-gray-200/80 hover:border-gray-300 dark:border-white/[0.08] dark:hover:border-white/10'
                }`}
              >
                <span
                  className="flex h-16 w-full overflow-hidden rounded-lg ring-1 ring-black/[0.06] dark:ring-white/10"
                  style={{ background: isDark ? '#0c0f1a' : '#f8f9fb' }}
                >
                  <span className="h-full w-[12%]" style={{ background: colors.nav }} />
                  <span className="h-full w-[18%]" style={{ background: colors.secondary }} />
                  <span className="h-full w-[20%]" style={{ background: colors.list }} />
                  <span className="flex h-full flex-1 items-center justify-center p-1.5" style={{ background: colors.content }}>
                    <span
                      className="h-full w-full rounded-md border border-black/5 shadow-sm dark:border-white/10"
                      style={{ background: colors.cardSolid }}
                    />
                  </span>
                </span>
                <span className={`text-xs font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-600 dark:text-gray-300'}`}>
                  {t(`appearance.region.${preset.key}`)}
                </span>
              </SurfaceButton>
            )
          })}
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.regionHint')}</p>
      </div>

      {/* 软件背景 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.backgroundTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.backgroundSubtitle')}</p>
        </div>
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-7">
          {BACKGROUND_PRESETS.map((preset) => {
            const isActive = background === preset.key
            return (
              <SurfaceButton
                key={preset.key}
                onClick={() => onBackgroundChange(preset.key)}
                className={`group flex flex-col items-center gap-2 rounded-xl border p-1.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500  dark:border-blue-400/60'
                    : 'border-gray-200/80 hover:border-gray-300 dark:border-white/[0.08] dark:hover:border-white/10'
                }`}
              >
                <span
                  className="h-14 w-full rounded-lg ring-1 ring-black/[0.06] dark:ring-white/10"
                  style={backgroundPreviewStyle(preset.key, isDark, regionPalette)}
                />
                <span className={`text-xs font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-600 dark:text-gray-300'}`}>
                  {t(`appearance.background.${preset.key}`)}
                </span>
              </SurfaceButton>
            )
          })}
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.backgroundHint')}</p>
      </div>

      {/* 毛玻璃（亚克力）材质 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.glassTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.glassSubtitle')}</p>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] p-4 dark:border-white/[0.06] ">
          <div className="flex-1">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('appearance.glassLabel')}</label>
            <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{t('appearance.glassHint')}</p>
          </div>
          <SurfaceButton
            onClick={() => onGlassChange(!glass)}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
              glass ? 'bg-blue-500' : 'bg-gray-300 dark:bg-gray-600'
            }`}
          >
            <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
              glass ? 'translate-x-5' : 'translate-x-0.5'
            }`} style={{ marginTop: '2px' }} />
          </SurfaceButton>
        </div>
      </div>

      {/* 悬停提示气泡 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.tooltipTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.tooltipSubtitle')}</p>
        </div>
        <div className="grid grid-cols-3 gap-3">
          {tooltipStyleOptions.map((opt) => {
            const isActive = tooltipStyle === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                onClick={() => setTooltipStyle(opt.key)}
                className={`group flex flex-col items-center gap-2 rounded-xl border px-3 py-3.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <span className={`px-2.5 py-1 text-[11px] leading-none ${tooltipPreviewStyles[opt.key]}`}>
                  {t('appearance.tooltipPreview')}
                </span>
                <span className={`text-xs font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-600 dark:text-gray-300'}`}>
                  {t(opt.labelKey)}
                </span>
                <span className="text-center text-[11px] text-gray-400 dark:text-gray-500">{t(opt.descKey)}</span>
              </SurfaceButton>
            )
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-xs text-gray-500 dark:text-gray-400">{t('appearance.tooltipSide')}</span>
          {tooltipSideOptions.map((opt) => {
            const Icon = opt.icon
            const isActive = tooltipSide === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                onClick={() => setTooltipSide(opt.key)}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition-all ${
                  isActive
                    ? 'border-blue-500 bg-blue-50 text-blue-700 dark:border-blue-400/60 dark:bg-blue-950/30 dark:text-blue-200'
                    : 'border-gray-200/80 text-gray-500 hover:bg-gray-50 dark:border-white/[0.08] dark:text-gray-400 dark:hover:bg-white/[0.04]'
                }`}
              >
                <Icon size={12} />
                {t(opt.labelKey)}
              </SurfaceButton>
            )
          })}
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.tooltipHint')}</p>
      </div>

      {/* 界面字体 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.fontTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.fontSubtitle')}</p>
        </div>
        <div className="space-y-3">
          <Select
            value={fontFamily}
            onChange={onFontFamilyChange}
            options={fontOptions}
            searchable
            searchPlaceholder={t('appearance.fontSearch')}
            ariaLabel={t('appearance.fontTitle')}
          />
          <Input
            key={fontFamily}
            size="sm"
            defaultValue={isPresetFont ? '' : fontFamily}
            placeholder={t('appearance.fontCustomPlaceholder')}
            aria-label={t('appearance.fontCustom')}
            onKeyDown={(e) => { if (e.key === 'Enter') applyCustomFont(e.currentTarget.value) }}
            onBlur={(e) => applyCustomFont(e.currentTarget.value)}
          />
          <div className="flex items-center gap-3 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] px-4 py-3 dark:border-white/[0.06]">
            <span className="text-2xl leading-none text-gray-800 dark:text-gray-100" style={{ fontFamily: fontFamilyStack(fontFamily) }}>
              {t('appearance.fontPreview')} Aa 123
            </span>
            <span className="truncate text-xs text-gray-400 dark:text-gray-500">
              {isPresetFont ? t(`appearance.fontFamily.${fontFamily}`) : fontFamily}
            </span>
          </div>
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.fontHint')}</p>
      </div>

      {/* 正文字号 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.fontSizeTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.fontSizeSubtitle')}</p>
        </div>
        <div className="flex items-center gap-4">
          <Slider
            tone="blue"
            min={FONT_SIZE_MIN}
            max={FONT_SIZE_MAX}
            step={1}
            value={displaySize}
            onChange={(e) => scheduleSize(Number(e.target.value))}
            aria-label={t('appearance.fontSizeTitle')}
            className="flex-1"
          />
          <div className="w-24 shrink-0">
            <Input
              size="sm"
              type="number"
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              value={sizeText}
              aria-label={t('appearance.fontSizeTitle')}
              onChange={(e) => {
                setSizeEdit({ base: fontSize, text: e.target.value })
                const n = Number.parseInt(e.target.value, 10)
                if (Number.isFinite(n)) scheduleSize(n)
              }}
              onKeyDown={(e) => { if (e.key === 'Enter') applySizeText(e.currentTarget.value) }}
              onBlur={(e) => applySizeText(e.currentTarget.value)}
              iconRight={<span className="text-[11px] text-gray-400">px</span>}
            />
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {FONT_SIZE_PRESETS.map((size) => (
            <SurfaceButton
              key={size}
              variant="card"
              selected={displaySize === size}
              onClick={() => commitSize(size)}
              className="flex w-auto items-center justify-center px-3 py-1.5 text-xs font-medium text-gray-600 dark:text-gray-300"
            >
              {size}px
            </SurfaceButton>
          ))}
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.fontSizeHint')}</p>
      </div>

      {/* 界面缩放 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('appearance.zoomTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('appearance.zoomSubtitle')}</p>
        </div>
        <div className="grid grid-cols-5 gap-3">
          {UI_ZOOM_PRESETS.map((zoom) => {
            const isActive = uiZoom === zoom
            return (
              <SurfaceButton
                key={zoom}
                onClick={() => onUiZoomChange(zoom)}
                className={`flex flex-col items-center gap-1.5 rounded-xl border px-3 py-4 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <span className={`text-lg font-semibold leading-none ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-700 dark:text-gray-300'}`}>
                  {zoom}%
                </span>
                {zoom === 100 && (
                  <span className="text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.zoomDefault')}</span>
                )}
              </SurfaceButton>
            )
          })}
        </div>
        <p className="mt-3 text-[11px] text-gray-400 dark:text-gray-500">{t('appearance.zoomHint')}</p>
      </div>

      {/* 圆角与密度等外观能力预留位 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="rounded-xl border border-dashed border-gray-200 px-4 py-6 text-center dark:border-white/[0.1]">
          <p className="text-xs text-gray-400 dark:text-gray-500">{t('appearance.moreSoon')}</p>
        </div>
      </div>
    </div>
  )
}

/* ─── Navigation Settings Section ─── */

function NavigationSettingsSection({
  fixedNavItems,
  dynamicNavItems,
  pinnedNavItems,
  setFixedNavItems,
  setDynamicNavItems,
  setPinnedNavItems,
  navStyle,
  secondaryMenuStyle,
  dynamicNavLimit,
  onNavStyleChange,
  onMenuStyleChange,
  onDynamicNavLimitChange,
  onResetNav,
}: {
  fixedNavItems: string[]
  dynamicNavItems: string[]
  pinnedNavItems: string[]
  setFixedNavItems: (items: string[]) => void
  setDynamicNavItems: (items: string[]) => void
  setPinnedNavItems: (items: string[]) => void
  navStyle: NavStyle
  secondaryMenuStyle: SecondaryMenuStyle
  dynamicNavLimit: number
  onNavStyleChange: (v: NavStyle) => void
  onMenuStyleChange: (v: SecondaryMenuStyle) => void
  onDynamicNavLimitChange: (v: number) => void
  onResetNav: () => void
}) {
  const { t } = useTranslation('settings')
  const [dragging, setDragging] = useState<NavDragState | null>(null)
  const [dropTarget, setDropTarget] = useState<{ zone: NavZone; index: number } | null>(null)

  const fixedItems = useMemo(() => resolveNavItems(fixedNavItems), [fixedNavItems])
  const dynamicItems = useMemo(() => resolveNavItems(dynamicNavItems), [dynamicNavItems])
  /** 收纳在设置「功能管理」但尚未进入任何分区的入口：可加回动态区再上导航 */
  const availableItems = useMemo(
    () => resolveNavItems(SETTINGS_NAV_PATHS).filter((item) => !fixedNavItems.includes(item.path) && !dynamicNavItems.includes(item.path)),
    [fixedNavItems, dynamicNavItems],
  )
  const pinnedSet = useMemo(() => new Set(pinnedNavItems), [pinnedNavItems])

  const handleDragStart = (path: string, from: NavZone) => setDragging({ path, from })

  const handleDragEnd = () => {
    setDragging(null)
    setDropTarget(null)
  }

  const handleDragOverItem = (zone: NavZone, index: number) => setDropTarget({ zone, index })

  /** 松手：同区重排，跨区则移动归属（拖进固定区即脱离开关控制） */
  const handleDrop = (zone: NavZone, index: number) => {
    const current = dragging
    setDragging(null)
    setDropTarget(null)
    if (!current) return
    const { path, from } = current
    if (from === zone) {
      const next = reorderNavPaths(from === 'fixed' ? fixedNavItems : dynamicNavItems, path, index)
      if (from === 'fixed') setFixedNavItems(next)
      else setDynamicNavItems(next)
      return
    }
    const nextFrom = (from === 'fixed' ? fixedNavItems : dynamicNavItems).filter((p) => p !== path)
    const target = zone === 'fixed' ? fixedNavItems : dynamicNavItems
    const at = Math.max(0, Math.min(index, target.length))
    const nextTo = [...target.slice(0, at), path, ...target.slice(at)]
    if (zone === 'fixed') {
      setFixedNavItems(nextTo)
      setDynamicNavItems(nextFrom)
      // 固定区不受开关控制：从动态区的开启集合里摘掉
      if (pinnedSet.has(path)) setPinnedNavItems(pinnedNavItems.filter((p) => p !== path))
    } else {
      setDynamicNavItems(nextTo)
      setFixedNavItems(nextFrom)
    }
  }

  /** 点击箭头：整条搬到另一个区（拖拽的替代路径） */
  const handleMove = (path: string, from: NavZone) => {
    const zone: NavZone = from === 'fixed' ? 'dynamic' : 'fixed'
    const nextFrom = (from === 'fixed' ? fixedNavItems : dynamicNavItems).filter((p) => p !== path)
    const nextTo = [...(zone === 'fixed' ? fixedNavItems : dynamicNavItems), path]
    if (zone === 'fixed') {
      setFixedNavItems(nextTo)
      setDynamicNavItems(nextFrom)
      if (pinnedSet.has(path)) setPinnedNavItems(pinnedNavItems.filter((p) => p !== path))
    } else {
      setDynamicNavItems(nextTo)
      setFixedNavItems(nextFrom)
    }
  }

  const handleTogglePinned = (path: string) => {
    setPinnedNavItems(pinnedSet.has(path) ? pinnedNavItems.filter((p) => p !== path) : [...pinnedNavItems, path])
  }

  /** 动态区里来自设置「功能管理」的条目可收回池里（同时摘掉开关） */
  const handleRemoveFromDynamic = (path: string) => {
    setDynamicNavItems(dynamicNavItems.filter((p) => p !== path))
    if (pinnedSet.has(path)) setPinnedNavItems(pinnedNavItems.filter((p) => p !== path))
  }

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{t('navigation.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
          {t('navigation.subtitle')}
        </p>
      </div>

      {/* Nav Style Selector */}
      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('navigation.navStyle')}</label>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {navStyleOptions.map((opt) => {
            const Icon = opt.icon
            const isActive = navStyle === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                onClick={() => onNavStyleChange(opt.key)}
                className={`group relative flex items-center gap-3 rounded-xl border px-4 py-3.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${ isActive ? 'bg-blue-500 text-white' : 'bg-[var(--region-card-soft)] text-gray-500 group-hover:bg-gray-200 dark:text-gray-400' }`}>
                  <Icon size={18} />
                </div>
                <div className="min-w-0 text-left">
                  <div className={`text-sm font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-700 dark:text-gray-300'}`}>
                    {t(opt.labelKey)}
                  </div>
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">{t(opt.descKey)}</div>
                </div>
                {isActive && (
                  <div className="absolute -top-px -right-px rounded-bl-lg rounded-tr-[10px] bg-blue-500 px-2 py-0.5 text-[10px] font-medium text-white">
                    {t('app.current')}
                  </div>
                )}
              </SurfaceButton>
            )
          })}
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500">{t('navigation.navStyleHint')}</p>
      </div>

      {/* Secondary Menu Style Selector */}
      <div className="space-y-3">
        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('navigation.menuStyle')}</label>
        <div className="grid grid-cols-2 gap-3">
          {menuStyleOptions.map((opt) => {
            const Icon = opt.icon
            const isActive = secondaryMenuStyle === opt.key
            return (
              <SurfaceButton
                key={opt.key}
                onClick={() => onMenuStyleChange(opt.key)}
                className={`group relative flex items-center gap-3 rounded-xl border px-4 py-3.5 transition-all duration-200 ${
                  isActive
                    ? 'border-blue-500 bg-blue-50/60  dark:border-blue-400/60 dark:bg-blue-950/30'
                    : 'border-gray-200/80 hover:border-blue-200 hover:bg-blue-50/60 dark:border-white/[0.08] dark:hover:border-blue-500/30 dark:hover:bg-blue-950/20'
                }`}
              >
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg transition-colors ${ isActive ? 'bg-blue-500 text-white' : 'bg-[var(--region-card-soft)] text-gray-500 group-hover:bg-gray-200 dark:text-gray-400' }`}>
                  <Icon size={18} />
                </div>
                <div className="min-w-0 text-left">
                  <div className={`text-sm font-medium ${isActive ? 'text-blue-700 dark:text-blue-200' : 'text-gray-700 dark:text-gray-300'}`}>
                    {t(opt.labelKey)}
                  </div>
                  <div className="text-[11px] text-gray-400 dark:text-gray-500">{t(opt.descKey)}</div>
                </div>
                {isActive && (
                  <div className="absolute -top-px -right-px rounded-bl-lg rounded-tr-[10px] bg-blue-500 px-2 py-0.5 text-[10px] font-medium text-white">
                    {t('app.current')}
                  </div>
                )}
              </SurfaceButton>
            )
          })}
        </div>
        <p className="text-xs text-gray-400 dark:text-gray-500">{t('navigation.menuStyleHint')}</p>
      </div>

      {/* 固定区 / 动态区：拖动条目调整顺序或跨区移动 */}
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-gray-400 dark:text-gray-500">{t('navigation.zoneDragHint')}</p>
          <Button variant="soft" tone="gray" className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-[var(--region-card-soft)] px-3 py-1.5 text-xs text-gray-600 transition-all hover:border-blue-300 hover:text-blue-600 dark:border-white/[0.08] dark:text-gray-400" onClick={onResetNav}>
            <RotateCcw size={13} />
            {t('navigation.zoneReset')}
          </Button>
        </div>

        {/* 固定区 */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('navigation.fixedZone')}</label>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">{t('navigation.fixedZoneHint')}</span>
          </div>
          <div
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropTarget({ zone: 'fixed', index: fixedItems.length }) }}
            onDrop={(e) => { e.preventDefault(); handleDrop('fixed', fixedItems.length) }}
            className={`space-y-1.5 rounded-xl border border-dashed p-2 transition-colors ${
              dropTarget?.zone === 'fixed' && !dragging
                ? 'border-blue-300 bg-blue-50/40 dark:border-blue-500/40 dark:bg-blue-950/20'
                : 'border-gray-200 dark:border-white/[0.08]'
            }`}
          >
            {fixedItems.map((item, index) => (
              <NavZoneRow
                key={item.path}
                item={item}
                zone="fixed"
                index={index}
                isPinned={false}
                isDragging={dragging?.path === item.path}
                isDropTarget={dropTarget?.zone === 'fixed' && dropTarget?.index === index}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragOverItem={handleDragOverItem}
                onDropItem={handleDrop}
                onMove={handleMove}
              />
            ))}
            {fixedItems.length === 0 && (
              <p className="px-3 py-5 text-center text-xs text-gray-400 dark:text-gray-500">{t('navigation.zoneEmpty')}</p>
            )}
          </div>
        </div>

        {/* 动态区 */}
        <div className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('navigation.dynamicZone')}</label>
            <span className="text-[11px] text-gray-400 dark:text-gray-500">{t('navigation.dynamicZoneHint')}</span>
          </div>
          <div className="flex items-center justify-between gap-3 px-2.5">
            <span className="text-[13px] font-medium text-gray-600 dark:text-gray-300">{t('navigation.displayLimit')}</span>
            <Input
              type="number"
              min={0}
              max={20}
              size="sm"
              value={dynamicNavLimit}
              onChange={(e) => onDynamicNavLimitChange(Number.parseInt(e.target.value, 10))}
              aria-label={t('navigation.displayLimit')}
              className="w-20"
            />
          </div>
          <p className="px-2.5 text-xs text-gray-400 dark:text-gray-500">{t('navigation.displayLimitHint')}</p>
          <div
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; setDropTarget({ zone: 'dynamic', index: dynamicItems.length }) }}
            onDrop={(e) => { e.preventDefault(); handleDrop('dynamic', dynamicItems.length) }}
            className={`space-y-1.5 rounded-xl border border-dashed p-2 transition-colors ${
              dropTarget?.zone === 'dynamic' && !dragging
                ? 'border-blue-300 bg-blue-50/40 dark:border-blue-500/40 dark:bg-blue-950/20'
                : 'border-gray-200 dark:border-white/[0.08]'
            }`}
          >
            {dynamicItems.map((item, index) => (
              <NavZoneRow
                key={item.path}
                item={item}
                zone="dynamic"
                index={index}
                isPinned={pinnedSet.has(item.path)}
                isDragging={dragging?.path === item.path}
                isDropTarget={dropTarget?.zone === 'dynamic' && dropTarget?.index === index}
                onDragStart={handleDragStart}
                onDragEnd={handleDragEnd}
                onDragOverItem={handleDragOverItem}
                onDropItem={handleDrop}
                onToggle={handleTogglePinned}
                onMove={handleMove}
                onRemove={isSettingsNavPath(item.path) ? handleRemoveFromDynamic : undefined}
              />
            ))}
            {dynamicItems.length === 0 && (
              <p className="px-3 py-5 text-center text-xs text-gray-400 dark:text-gray-500">{t('navigation.zoneEmpty')}</p>
            )}
          </div>
        </div>

        {/* 可添加：收纳在设置「功能管理」的入口，加回动态区后可开关上导航 */}
        {availableItems.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-baseline justify-between gap-3">
              <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('navigation.availableZone')}</label>
              <span className="text-[11px] text-gray-400 dark:text-gray-500">{t('navigation.availableZoneHint')}</span>
            </div>
            <div className="space-y-1.5 rounded-xl border border-dashed border-gray-200 p-2 dark:border-white/[0.08]">
              {availableItems.map((item) => {
                const Icon = item.icon
                return (
                  <div key={item.path} className="flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13px] font-medium text-gray-600 dark:text-gray-300">
                    <Icon size={14} className="shrink-0 text-gray-400 dark:text-gray-500" />
                    <span className="min-w-0 flex-1 truncate">{t(item.labelKey)}</span>
                    <IconButton label={t('navigation.addToDynamic')} onClick={() => setDynamicNavItems([...dynamicNavItems, item.path])}>
                      <Plus size={14} />
                    </IconButton>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/* ─── 导航分区编辑：一行条目（固定区不可开关，动态区带开关） ─── */

type NavZone = 'fixed' | 'dynamic'

interface NavDragState {
  path: string
  from: NavZone
}

function NavZoneRow({
  item,
  zone,
  index,
  isPinned,
  isDragging,
  isDropTarget,
  onDragStart,
  onDragEnd,
  onDragOverItem,
  onDropItem,
  onToggle,
  onMove,
  onRemove,
}: {
  item: NavItem
  zone: NavZone
  index: number
  isPinned: boolean
  isDragging: boolean
  isDropTarget: boolean
  onDragStart: (path: string, from: NavZone) => void
  onDragEnd: () => void
  onDragOverItem: (zone: NavZone, index: number) => void
  onDropItem: (zone: NavZone, index: number) => void
  onToggle?: (path: string) => void
  onMove: (path: string, from: NavZone) => void
  onRemove?: (path: string) => void
}) {
  const { t } = useTranslation('settings')
  const Icon = item.icon
  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('text/plain', item.path)
        onDragStart(item.path, zone)
      }}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        e.preventDefault()
        // 必须阻止冒泡：否则外层的「追加到末尾」会覆盖行内算出的插入位置
        e.stopPropagation()
        e.dataTransfer.dropEffect = 'move'
        // 指针在条目下半部分时插到它后面，向上拖和向下拖都符合直觉
        const rect = e.currentTarget.getBoundingClientRect()
        onDragOverItem(zone, e.clientY > rect.top + rect.height / 2 ? index + 1 : index)
      }}
      onDrop={(e) => { e.preventDefault(); e.stopPropagation(); onDropItem(zone, index) }}
      className={`flex items-center gap-2.5 rounded-lg border bg-[var(--region-card-soft)] px-3 py-2 transition-colors ${
        isDragging ? 'border-blue-300 opacity-40 dark:border-blue-500/50' : 'border-gray-100 dark:border-white/[0.06]'
      } ${isDropTarget ? 'border-t-2 border-t-blue-500' : ''}`}
    >
      <GripVertical size={14} className="shrink-0 cursor-grab text-gray-300 dark:text-gray-600" />
      <Icon size={14} className="shrink-0 text-gray-400" />
      <span className="min-w-0 flex-1 truncate text-sm text-gray-700 dark:text-gray-300">{t(item.labelKey)}</span>

      {/* 跨区移动的键盘/点击替代：不依赖拖拽也能调整归属 */}
      <SurfaceButton
        onClick={() => onMove(item.path, zone)}
        title={t(zone === 'fixed' ? 'navigation.moveToDynamic' : 'navigation.moveToFixed')}
        className="rounded p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-blue-600 dark:hover:bg-white/[0.06] dark:hover:text-blue-400"
      >
        {zone === 'fixed' ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
      </SurfaceButton>

      {zone === 'dynamic' && onRemove && (
        <SurfaceButton
          onClick={() => onRemove(item.path)}
          title={t('navigation.removeFromDynamic')}
          className="rounded p-1 text-gray-400 transition-colors hover:bg-gray-100 hover:text-red-500 dark:hover:bg-white/[0.06] dark:hover:text-red-400"
        >
          <Minus size={14} />
        </SurfaceButton>
      )}

      {zone === 'dynamic' && onToggle && (
        <SurfaceButton
          onClick={() => onToggle(item.path)}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
            isPinned ? 'bg-blue-500' : 'bg-gray-300 glass dark:bg-gray-600'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
              isPinned ? 'translate-x-5' : 'translate-x-0.5'
            }`}
            style={{ marginTop: '2px' }}
          />
        </SurfaceButton>
      )}
    </div>
  )
}

/* ─── Default Models Section ─── */

function DefaultModelsSection({
  snapshot,
  models,
  onSettingChange,
  onNavigate,
}: {
  snapshot: IAppSettingsSnapshot | undefined
  models: { id: string; modelId: string; displayName: string; purpose: string; isVisible: boolean }[]
  onSettingChange: (key: string, value: string) => void
  onNavigate: (path: string) => void
}) {
  const { t } = useTranslation('settings')
  const chatModels = models.filter((m) => m.purpose === 'chat' && m.isVisible)
  const embeddingModels = models.filter((m) => m.purpose === 'embedding' && m.isVisible)

  return (
    <div className="space-y-8">
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{t('models.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('models.subtitle')}</p>
      </div>

      <div className="space-y-4">
        <DefaultModelSelect
          label={t('models.chat')}
          description={t('models.chatDesc')}
          value={snapshot?.defaultChatModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultChatModelId', v)}
        />
        <DefaultModelSelect
          label={t('models.chunk')}
          description={t('models.chunkDesc')}
          value={snapshot?.defaultChunkModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultChunkModelId', v)}
          placeholder={t('models.chunkPlaceholder')}
        />
        <DefaultModelSelect
          label={t('models.fast')}
          description={t('models.fastDesc')}
          value={snapshot?.defaultFastModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultFastModelId', v)}
        />
        <DefaultModelSelect
          label={t('models.wiki')}
          description={t('models.wikiDesc')}
          value={snapshot?.defaultWikiModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultWikiModelId', v)}
        />
        <DefaultModelSelect
          label={t('models.graph')}
          description={t('models.graphDesc')}
          value={snapshot?.defaultGraphModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultGraphModelId', v)}
        />
        <DefaultModelSelect
          label={t('models.noteAi')}
          description={t('models.noteAiDesc')}
          value={snapshot?.defaultNoteAiModelId || ''}
          models={chatModels}
          onChange={(v) => onSettingChange('DefaultNoteAiModelId', v)}
        />
        <DefaultModelSelect
          label={t('models.embedding')}
          description={t('models.embeddingDesc')}
          value={snapshot?.defaultEmbeddingModelId || ''}
          models={embeddingModels}
          onChange={(v) => onSettingChange('DefaultEmbeddingModelId', v)}
        />
      </div>

      {/* 知识图谱自动抽取：与图谱模型同区 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('models.graphTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('models.graphSubtitle')}</p>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] p-4 dark:border-white/[0.06] ">
          <div className="flex-1">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('models.graphAutoExtract')}</label>
            <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
              {t('models.graphAutoExtractHint')}
            </p>
          </div>
          <SurfaceButton
            onClick={() => onSettingChange('GraphAutoExtract', snapshot?.graphAutoExtract === 'true' ? 'false' : 'true')}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
              snapshot?.graphAutoExtract === 'true' ? 'bg-blue-500' : 'bg-gray-300 glass dark:bg-gray-600'
            }`}
          >
            <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
              snapshot?.graphAutoExtract === 'true' ? 'translate-x-5' : 'translate-x-0.5'
            }`} style={{ marginTop: '2px' }} />
          </SurfaceButton>
        </div>
        <p className="mt-3 text-xs text-gray-400 dark:text-gray-500">
          {t('models.graphManualPrefix')}{' '}
          <Button variant="link" tone="blue" className="font-medium text-blue-500 hover:text-blue-600 dark:text-blue-400" onClick={() => onNavigate('/graph')}>
            {t('models.graphManualLink')}
          </Button>
          {' '}{t('models.graphManualSuffix')}
        </p>
      </div>

      {/* 自动生成 Embedding：与嵌入模型同区，保存笔记时即时建索引 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('models.embeddingTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('models.embeddingSubtitle')}</p>
        </div>
        <div className="flex items-start justify-between gap-4 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] p-4 dark:border-white/[0.06] ">
          <div className="flex-1">
            <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{t('models.autoEmbedding')}</label>
            <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
              {t('models.autoEmbeddingHint')}
            </p>
          </div>
          <SurfaceButton
            onClick={() => onSettingChange('AutoEmbedding', snapshot?.autoEmbedding === 'true' ? 'false' : 'true')}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
              snapshot?.autoEmbedding === 'true' ? 'bg-blue-500' : 'bg-gray-300 glass dark:bg-gray-600'
            }`}
          >
            <span className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition duration-200 ${
              snapshot?.autoEmbedding === 'true' ? 'translate-x-5' : 'translate-x-0.5'
            }`} style={{ marginTop: '2px' }} />
          </SurfaceButton>
        </div>
      </div>

      {/* 上下文窗口：与默认对话模型同区 */}
      <div className="border-t border-gray-100 pt-8 dark:border-white/[0.06]">
        <div className="mb-4">
          <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{t('models.contextTitle')}</h3>
          <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{t('models.contextSubtitle')}</p>
        </div>
        <div className="max-w-xs">
          <Input tone="blue"
            type="number"
            value={snapshot?.contextWindowSize?.toString() ?? ''}
            onChange={(e) => onSettingChange('ContextWindowSize', e.target.value || '')}
            placeholder={t('models.contextPlaceholder')}
            min={1}
            max={100}
            className="w-full"
          />
          <p className="mt-1.5 text-[11px] text-gray-400 dark:text-gray-500">
            {t('models.contextHint')}
          </p>
        </div>
      </div>
    </div>
  )
}

function DefaultModelSelect({
  label,
  description,
  value,
  models,
  onChange,
  placeholder,
}: {
  label: string
  description: string
  value: string
  models: { id: string; modelId: string; displayName: string }[]
  onChange: (value: string) => void
  placeholder?: string
}) {
  const { t } = useTranslation('settings')
  const placeholderText = placeholder ?? t('models.notSet')
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-gray-100 bg-[var(--region-card-soft)] p-4 sm:flex-row sm:items-start sm:justify-between sm:gap-4 dark:border-white/[0.06] ">
      <div className="flex-1">
        <label className="text-sm font-medium text-gray-700 dark:text-gray-300">{label}</label>
        <p className="mt-0.5 text-xs text-gray-400 dark:text-gray-500">{description}</p>
      </div>
      <Select
        value={value}
        onChange={onChange}
        options={[
          { value: '', label: placeholderText },
          ...models.map((m) => ({ value: m.id, label: `${m.displayName} (${m.modelId})` })),
        ]}
        placeholder={placeholderText}
        className="w-full sm:w-56"
      />
    </div>
  )
}

/* ─── Trash Section ─── */

function TrashSection({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { t } = useTranslation('settings')
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-50">{t('trash.title')}</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{t('trash.subtitle')}</p>
      </div>
      <Button variant="primary" tone="blue" className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-medium text-white shadow-sm shadow-blue-600/20 transition-all hover:bg-blue-700 hover:shadow-md active:scale-[0.98]" onClick={() => onNavigate('/trash')}>
        <Trash2 size={15} />
        {t('trash.open')}
      </Button>
    </section>
  )
}
