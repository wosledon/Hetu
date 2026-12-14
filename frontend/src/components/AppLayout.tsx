import { type ReactNode, useCallback, useContext, useState, useRef, useLayoutEffect, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useNavigate } from 'react-router-dom'
import { ChevronDown, Settings, Waypoints, Gauge, Inbox, PanelLeftClose, PanelLeftOpen, Ellipsis } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import Sidebar from './Sidebar'
import { EmbeddedLayoutContext } from './EmbeddedLayoutContext'
import BrandMark from './BrandMark'
import GithubEntry from './GithubEntry'
import VersionEntry from './VersionEntry'
import UpdatePanel from './UpdatePanel'
import SlidingPill from './SlidingPill'
import { segmentButtonClass, segmentTextClass } from '../utils/styles'
import { useUIStore } from '../stores/uiStore'
import { getNavItem, isSettingsNavPath, resolveNavItems } from '../utils/navItems'
import { inboxService } from '../services/inboxService'
import { IconButton, PillTabs, Tooltip, SurfaceButton } from './ui'
import { isTauri } from '../utils/tauri'

interface AppLayoutProps {
  children?: ReactNode
  mainContent: ReactNode
  showSidebar?: boolean
}

// 右侧独立分组：代理与用量
const secondaryNavItems = [
  { path: '/proxy', labelKey: 'nav:proxy', icon: Waypoints },
  { path: '/usage', labelKey: 'nav:usage', icon: Gauge },
  { path: '/inbox', labelKey: 'nav:inbox', icon: Inbox },
] as const

/**
 * 垂直胶囊导航项的选中/未选中样式：与水平导航共用 segmentButtonClass，
 * 选中态就是同一张白色凸起卡片（不是整块背景色）。
 */
const verticalNavItemClass = (isActive: boolean) =>
  isActive
    ? segmentTextClass(true)
    : `${segmentTextClass(false)} hover:bg-gray-100/80 dark:hover:bg-white/[0.06]`

/** 垂直导航的分组底槽：与顶部横栏装胶囊的容器同一套背景与圆角 */
const railTrackClass =
  'w-14 shrink-0 flex-col gap-0.5'

/**
 * 垂直列表（非胶囊）导航项样式：图标与标题一行左对齐，选中态为浅色底块。
 * 不用 SlidingPill，滑块那一套只服务胶囊排布。
 */
const verticalListItemClass = (isActive: boolean) =>
  isActive
    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300'
    : 'text-gray-500 hover:bg-gray-100/80 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-gray-200'

/** 导轨紧凑态上次判定（模块级，跨路由重挂载存活）：首帧即用对的样子，避免展开→收起闪烁 */
let lastRailCompact = false

/** 收件箱未读角标：与收件箱页共用查询缓存，读取/归档后自动刷新 */
function NavUnreadBadge({ dot = false }: { dot?: boolean }) {
  const { data } = useQuery({
    queryKey: ['inbox', 'unread-count'],
    queryFn: inboxService.getUnreadCount,
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  const count = data ?? 0
  if (count <= 0) return null
  if (dot) return <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-red-500" />
  return (
    <span className="ml-0.5 min-w-[16px] rounded-full bg-red-500 px-1 text-center text-[10px] font-medium leading-4 text-white">
      {count > 99 ? '99+' : count}
    </span>
  )
}

/** 徽标配色：BETA 走琥珀（实验性），NEW 走蓝（新功能） */
const NAV_BADGE_TONES: Record<string, string> = {
  'nav:beta': 'border-amber-300/70 bg-amber-50 text-amber-600 dark:border-amber-400/30 dark:bg-amber-950/40 dark:text-amber-300',
  'nav:new': 'border-blue-300/70 bg-blue-50 text-blue-600 dark:border-blue-400/30 dark:bg-blue-950/40 dark:text-blue-300',
}

/** 导航项状态角标（如实验性入口的 BETA / 新功能 NEW），跟在标题后面不抢焦点 */
function NavBadge({ badgeKey }: { badgeKey: string }) {
  const { t } = useTranslation()
  const tone = NAV_BADGE_TONES[badgeKey] ?? NAV_BADGE_TONES['nav:beta']
  return (
    <span className={`ml-0.5 shrink-0 rounded border px-1 text-[9px] font-semibold leading-[14px] tracking-wide ${tone}`}>
      {t(badgeKey)}
    </span>
  )
}

export default function AppLayout({ children, mainContent, showSidebar = true }: AppLayoutProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const navigateTransition = useCallback((path: string) => navigate(path), [navigate])
  const location = useLocation()
  const desktop = isTauri()
  const embedded = useContext(EmbeddedLayoutContext)
  const appName = useUIStore((state) => state.appName)
  const pinnedNavItems = useUIStore((state) => state.pinnedNavItems)
  const fixedNavPaths = useUIStore((state) => state.fixedNavItems)
  const dynamicNavPaths = useUIStore((state) => state.dynamicNavItems)
  const lastMoreItem = useUIStore((state) => state.lastMoreItem)
  const setLastMoreItem = useUIStore((state) => state.setLastMoreItem)
  const navStyle = useUIStore((state) => state.navStyle)
  const navCollapsed = useUIStore((state) => state.navCollapsed)
  const toggleNav = useUIStore((state) => state.toggleNav)
  const isVerticalList = navStyle === 'verticalList'
  /** 垂直列表展开态：图标与标题同行 */
  const isListExpanded = isVerticalList && !navCollapsed
  /** 垂直列表折叠态：仅图标窄导轨（胶囊样式仍保留图标 + 小字） */
  const isListIconOnly = isVerticalList && navCollapsed
  const [moreOpen, setMoreOpen] = useState(false)
  const [moreMenuPos, setMoreMenuPos] = useState<{ top: number; left: number } | null>(null)
  const moreBtnRef = useRef<HTMLButtonElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const [railCompact, setRailCompact] = useState(lastRailCompact)

  // 固定区 / 动态区都由设置里的拖动结果决定：固定区恒显示，动态区按开关分流到导航或「更多」
  // 已移入设置页的入口不参与主导航（历史设置里残留的成员也在此过滤）
  const pinnedSet = useMemo(() => new Set(pinnedNavItems), [pinnedNavItems])
  const fixedZonePaths = useMemo(() => fixedNavPaths.filter((path) => !isSettingsNavPath(path)), [fixedNavPaths])
  const dynamicZonePaths = useMemo(() => dynamicNavPaths.filter((path) => !isSettingsNavPath(path)), [dynamicNavPaths])
  const fixedItems = useMemo(() => resolveNavItems(fixedZonePaths), [fixedZonePaths])
  const pinnedItems = useMemo(
    () => resolveNavItems(dynamicZonePaths).filter((item) => pinnedSet.has(item.path)),
    [dynamicZonePaths, pinnedSet],
  )
  const unpinnedItems = useMemo(
    () => resolveNavItems(dynamicZonePaths).filter((item) => !pinnedSet.has(item.path)),
    [dynamicZonePaths, pinnedSet],
  )

  const isVertical = navStyle === 'vertical' || isVerticalList
  // 非垂直导航固定平铺：用派生值代替「在 effect 里同步 setState 复位」
  const railCompactActive = isVertical && railCompact

  const lastMoreItemData = useMemo(
    () => (lastMoreItem && !pinnedSet.has(lastMoreItem) ? getNavItem(lastMoreItem) ?? null : null),
    [lastMoreItem, pinnedSet],
  )

  // 垂直胶囊：高度足够时全部平铺，高度不足时才把可配置项收进"更多"。
  // 判定放在布局效应里（首帧绘制前生效）：放在被动效应里会先绘制一帧展开态再收起，
  // 导轨 visibly 闪一下。同时把上次判定缓存到模块级，重挂载首帧即用对的样子。
  useLayoutEffect(() => {
    if (!isVertical) return
    const el = railRef.current
    if (!el) return
    // 实测内容高度（临时隐藏 flex-1 占位，offsetTop 差自然包含 gap 与 margin）
    const measure = () => {
      const spacer = el.querySelector<HTMLElement>('[data-rail-spacer]')
      const prevDisplay = spacer?.style.display
      if (spacer) spacer.style.display = 'none'
      const nonSpacer = Array.from(el.children).filter((c) => c !== spacer) as HTMLElement[]
      const content = nonSpacer.length === 0 ? 0
        : nonSpacer[nonSpacer.length - 1].offsetTop + nonSpacer[nonSpacer.length - 1].offsetHeight - nonSpacer[0].offsetTop
      if (spacer && prevDisplay !== undefined) spacer.style.display = prevDisplay
      return content
    }
    const apply = (compact: boolean) => {
      lastRailCompact = compact
      setRailCompact(compact)
    }
    const check = () => {
      const content = measure()
      if (content > el.clientHeight + 1) { apply(true); return }
      // 收起态或刚切回垂直导航：估算展开全部可配置项后的增量，放得下则恢复平铺
      const itemEl = el.querySelector<HTMLElement>('[data-rail-item]')
      const itemWithGap = (itemEl?.offsetHeight ?? 52) + 2
      const lm = lastMoreItemData ? 1 : 0
      const more = unpinnedItems.length > 0 ? 1 : 0
      // 展开态要把「动态区全部入口」都平铺出来：用动态区总数估算增量
      const delta = (dynamicZonePaths.length - pinnedItems.length - lm - more) * itemWithGap
      if (el.clientHeight - content >= delta - 1) apply(false)
    }
    check()
    const observer = new ResizeObserver(check)
    observer.observe(el)
    return () => observer.disconnect()
  }, [isVertical, dynamicZonePaths.length, pinnedItems.length, unpinnedItems.length, lastMoreItemData])

  const renderNavButton = (item: { path: string; labelKey: string; icon: React.ComponentType<{ size?: number }>; badgeKey?: string }) => {
    const Icon = item.icon
    const label = t(item.labelKey)
    const isActive = location.pathname === item.path
    return (
      <SurfaceButton
        key={item.path}
        onClick={() => navigateTransition(item.path)}
        data-pill-key={item.path}
        className={`relative flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-[13px] font-medium transition-all ${segmentTextClass(isActive)}`}
      >
        <Icon size={14} />
        {label}
        {item.path === '/inbox' && <NavUnreadBadge />}
        {item.badgeKey && <NavBadge badgeKey={item.badgeKey} />}
      </SurfaceButton>
    )
  }

  // 垂直胶囊：图标 + 小字标签，纵向堆叠于最左侧
  // 垂直列表：展开时图标与标题同行，折叠时仅图标
  const renderVerticalNavButton = (item: { path: string; labelKey: string; icon: React.ComponentType<{ size?: number }>; badgeKey?: string }) => {
    const Icon = item.icon
    const label = t(item.labelKey)
    const isActive = location.pathname === item.path
    return (
      <SurfaceButton
        key={item.path}
        onClick={() => navigateTransition(item.path)}
        title={label}
        data-rail-item=""
        data-pill-key={item.path}
        className={
          isListExpanded
            ? `relative flex w-full shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all ${verticalListItemClass(isActive)}`
            : isListIconOnly
              ? `relative flex h-10 w-12 shrink-0 items-center justify-center rounded-lg transition-all ${verticalListItemClass(isActive)}`
              : `relative flex w-12 shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium transition-all ${verticalNavItemClass(isActive)}`
        }
      >
        <Icon size={isListExpanded ? 16 : 18} />
        {!isListIconOnly && <span className="max-w-full truncate">{label}</span>}
        {item.path === '/inbox' && <NavUnreadBadge dot={isListIconOnly} />}
        {item.badgeKey && !isListIconOnly && <NavBadge badgeKey={item.badgeKey} />}
        {item.badgeKey && isListIconOnly && (
          <span className={`absolute right-1 top-1 h-1.5 w-1.5 rounded-full ${item.badgeKey === 'nav:new' ? 'bg-blue-500' : 'bg-amber-500'}`} />
        )}
      </SurfaceButton>
    )
  }

  const openMoreMenu = () => {
    if (moreOpen) { setMoreOpen(false); return }
    const rect = moreBtnRef.current?.getBoundingClientRect()
    if (!rect) return
    // 垂直样式时菜单在按钮右侧展开，顶部样式时在下方展开
    setMoreMenuPos(
      isVertical
        ? { top: rect.top, left: rect.right + 8 }
        : { top: rect.bottom + 4, left: rect.left }
    )
    setMoreOpen(true)
  }

  // 贴边修正：菜单渲染后量一次真实尺寸，超出视口就回拉
  // （垂直胶囊里「更多」常位于下半屏，菜单会顶出屏幕底部）
  useLayoutEffect(() => {
    if (!moreOpen || !moreMenuPos) return
    const el = moreMenuRef.current
    if (!el) return
    const { width, height } = el.getBoundingClientRect()
    const top = Math.min(moreMenuPos.top, Math.max(8, window.innerHeight - height - 8))
    const left = Math.min(moreMenuPos.left, Math.max(8, window.innerWidth - width - 8))
    if (Math.abs(top - moreMenuPos.top) > 0.5 || Math.abs(left - moreMenuPos.left) > 0.5) {
      setMoreMenuPos({ top, left })
    }
  }, [moreOpen, moreMenuPos])

  const moreMenu = unpinnedItems.length > 0 && moreOpen && moreMenuPos && createPortal(
    <>
      <div
        className="fixed inset-0 z-[99998]"
        onClick={() => setMoreOpen(false)}
      />
      <div
        ref={moreMenuRef}
        className="animate-popover fixed z-[99999] w-40 rounded-xl border border-gray-200/80 bg-white glass glass-float p-1.5 shadow-lg dark:border-white/[0.08] dark:bg-gray-800"
        style={{
          top: moreMenuPos.top,
          left: moreMenuPos.left,
        }}
      >
        {unpinnedItems.map((item) => {
          const Icon = item.icon
          const isActive = location.pathname === item.path
          return (
            <SurfaceButton
              key={item.path}
              onClick={() => { navigateTransition(item.path); setLastMoreItem(item.path); setMoreOpen(false) }}
              className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-[13px] transition-colors ${
                isActive
                  ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/30 dark:text-blue-300'
                  : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[0.06]'
              }`}
            >
              <Icon size={14} />
              {t(item.labelKey)}
              {item.badgeKey && <NavBadge badgeKey={item.badgeKey} />}
            </SurfaceButton>
          )
        })}
      </div>
    </>,
    document.body
  )

  const railExpanded = !railCompactActive

  /** 垂直导航分组容器：胶囊态套 SlidingPill 滑块；列表展开态普通纵向排列；折叠态仅图标无底槽 */
  const railTrack = (trackId: string, children: ReactNode) =>
    isListExpanded ? (
      <div className="flex w-full shrink-0 flex-col gap-0.5">{children}</div>
    ) : isListIconOnly ? (
      <div className="flex w-full shrink-0 flex-col items-center gap-1">{children}</div>
    ) : (
      <SlidingPill
        value={location.pathname}
        orientation="vertical"
        trackId={trackId}
        className={railTrackClass}
        pillClassName="bg-white shadow-sm dark:bg-white/10"
      >
        {children}
      </SlidingPill>
    )

  const railDividerClass = isListExpanded
    ? 'my-1.5 h-px w-full bg-gray-200 dark:bg-white/10'
    : 'my-1.5 h-px w-7 bg-gray-300 dark:bg-white/10'

  const verticalRail = (
    <nav className={`flex shrink-0 flex-col bg-[var(--region-nav-solid,var(--region-nav))] ${isListExpanded ? 'w-52' : 'w-16'}`}>
      {/* 导轨与内容区同处一块亚克力面（材质挂在 AppLayout 根上），中间只留一条分隔线，
          拼接处不圆角，整软件只有外框四个角是圆的。滚动条必须隐藏：占位会吃掉 64px
          内容区 ~7px，胶囊轨道被挤到左边（右侧露底色），且内容跨过溢出阈值时滚动条
          出现/消失会让整条轨道左右跳。滚轮滚动仍可用。 */}
      <div
        ref={railRef}
        className={`flex min-h-0 w-full flex-1 flex-col gap-1.5 overflow-y-auto py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${isListExpanded ? 'items-stretch px-2' : 'items-center'}`}
      >
      {isListExpanded ? (
        <div className="mb-1 flex items-center gap-1">
          <SurfaceButton
            onClick={() => navigateTransition('/')}
            title={appName}
            className="flex min-w-0 flex-1 items-center gap-2.5 rounded-lg px-3 py-2 transition-opacity hover:opacity-80"
          >
            <BrandMark size={30} />
          </SurfaceButton>
          {!desktop && (
            <IconButton
              variant="ghost"
              tone="gray"
              className="mr-0.5 shrink-0"
              label={t('nav:collapseNav')}
              onClick={toggleNav}
            >
              <PanelLeftClose size={16} />
            </IconButton>
          )}
        </div>
      ) : isListIconOnly ? (
        <div className="mb-1 flex flex-col items-center gap-1">
          <IconButton
            variant="ghost"
            tone="gray"
            className="h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-80"
            label={appName}
            onClick={() => navigateTransition('/')}
          >
            <BrandMark size={34} />
          </IconButton>
          {!desktop && (
            <Tooltip content={t('nav:expandNav')}>
              <SurfaceButton
                onClick={toggleNav}
                aria-label={t('nav:expandNav')}
                className={`flex h-10 w-12 shrink-0 items-center justify-center rounded-lg transition-all ${verticalListItemClass(false)}`}
              >
                <PanelLeftOpen size={18} />
              </SurfaceButton>
            </Tooltip>
          )}
        </div>
      ) : (
        <IconButton variant="ghost" tone="gray" className="mb-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-opacity hover:opacity-80" label={appName} onClick={() => navigateTransition('/')}  title={appName}>
          <BrandMark size={34} />
        </IconButton>
      )}
      {railTrack('rail-main', (
        <>
          {fixedItems.map(renderVerticalNavButton)}

          {/* 与水平导航一致：固定项与动态项合轨，中间一条分隔线 */}
          {(railExpanded || pinnedItems.length > 0 || lastMoreItemData || unpinnedItems.length > 0) && (
            <div className={railDividerClass} />
          )}

          {railExpanded
            ? resolveNavItems(dynamicZonePaths).map(renderVerticalNavButton)
            : pinnedItems.map(renderVerticalNavButton)}

          {!railExpanded && lastMoreItemData && renderVerticalNavButton(lastMoreItemData)}

          {!railExpanded && unpinnedItems.length > 0 && (
            <SurfaceButton
              ref={moreBtnRef}
              onClick={openMoreMenu}
              title={t('nav:more')}
              data-rail-item=""
              className={
                isListExpanded
                  ? `flex w-full shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all ${verticalListItemClass(moreOpen)}`
                  : isListIconOnly
                    ? `flex h-10 w-12 shrink-0 items-center justify-center rounded-lg transition-all ${verticalListItemClass(moreOpen)}`
                    : `flex w-12 shrink-0 flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-all ${verticalNavItemClass(moreOpen)}`
              }
            >
              {isListIconOnly
                ? <Ellipsis size={18} />
                : <ChevronDown size={isListExpanded ? 16 : 18} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />}
              {!isListIconOnly && <span className="max-w-full truncate">{t('nav:more')}</span>}
            </SurfaceButton>
          )}
        </>
      ))}

      {railTrack('rail-secondary', secondaryNavItems.map(renderVerticalNavButton))}

      <div className="flex-1" data-rail-spacer="" />

      {railTrack('rail-bottom', (
        <>
          <GithubEntry variant={isListExpanded ? 'railList' : isListIconOnly ? 'railIcon' : 'rail'} />

          <SurfaceButton
            onClick={() => navigateTransition('/settings')}
            title={t('nav:settings')}
            data-rail-item=""
            data-pill-key="/settings"
            className={
              isListExpanded
                ? `relative flex w-full shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-all ${verticalListItemClass(location.pathname === '/settings')}`
                : isListIconOnly
                  ? `relative flex h-10 w-12 shrink-0 items-center justify-center rounded-lg transition-all ${verticalListItemClass(location.pathname === '/settings')}`
                  : `relative flex w-12 shrink-0 flex-col items-center gap-1 rounded-lg py-2 text-[10px] font-medium transition-all ${verticalNavItemClass(location.pathname === '/settings')}`
            }
          >
            <Settings size={isListExpanded ? 16 : 18} />
            {!isListIconOnly && <span className="max-w-full truncate">{t('nav:settings')}</span>}
          </SurfaceButton>

          <VersionEntry variant={isListExpanded ? 'railList' : isListIconOnly ? 'railIcon' : 'rail'} />
        </>
      ))}
      </div>
    </nav>
  )

  if (embedded) {
    return (
      <div className="flex min-h-0 min-w-0 flex-1">
        {showSidebar && <Sidebar />}
        {children}
        {mainContent}
      </div>
    )
  }

  return (
    /* 整软件是一块亚克力面：材质挂在根上，内部各面板透明、仅用区域底色区分（不画分隔线），
       内容区是带圆角与投影的浮层面板；外框圆角由根的 rounded-2xl + overflow-hidden 裁切。
       材质用默认卡片的 soft 档（32% 白）才有透出画布的亚克力质感；关掉毛玻璃时
       伪材质消失，靠根自身的 bg-white 退回纯白面板（与 Card 的降级行为一致）。 */
    <div className={`${desktop ? 'desktop-window-frame rounded-none' : 'rounded-2xl'} relative flex h-full min-h-0 min-w-0 overflow-hidden glass [--glass-bg:var(--glass-track-bg)] text-gray-900 dark:text-gray-100 ${isVertical ? 'flex-row' : 'flex-col'}`}>
      {isVertical ? verticalRail : (
      <nav className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center bg-[var(--region-nav-solid,var(--region-nav))] px-6">
        <div className="flex items-center justify-start">
          <SurfaceButton onClick={() => navigateTransition('/')} className="flex items-center gap-2.5 transition-opacity hover:opacity-80">
            <span className="flex h-9 w-9 items-center justify-center rounded-full">
              <BrandMark size={30} />
            </span>
            <span className="text-lg font-bold tracking-tight text-gray-800 dark:text-gray-100">{appName}</span>
          </SurfaceButton>
        </div>
        <div className="flex items-center justify-center gap-3">
          <SlidingPill value={location.pathname} trackId="top-main" className="justify-center gap-0.5" pillClassName="bg-white shadow-sm dark:bg-white/10">
          {fixedItems.map(renderNavButton)}

          {pinnedItems.length > 0 && (
            <div className="mx-1 h-5 w-px bg-gray-300 dark:bg-white/10" />
          )}

          {pinnedItems.map(renderNavButton)}

          {/* Dynamic recent item from "more" menu */}
          {lastMoreItemData && (
            <>
              <div className="mx-1 h-5 w-px bg-gray-300 dark:bg-white/10" />
              {renderNavButton(lastMoreItemData)}
            </>
          )}

          {/* "更多" dropdown */}
          {unpinnedItems.length > 0 && (
            <div className="relative">
              <SurfaceButton
                ref={moreBtnRef}
                onClick={openMoreMenu}
                className={`flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[13px] font-medium transition-all ${segmentButtonClass(moreOpen)}`}
              >
                {t('nav:more')}
                <ChevronDown size={12} className={`transition-transform ${moreOpen ? 'rotate-180' : ''}`} />              </SurfaceButton>
            </div>
          )}
          </SlidingPill>

          {/* 右侧独立分组：代理服务 / 用量统计 */}
          <PillTabs
            value={location.pathname}
            trackId="top-secondary"
            className="justify-center gap-0.5"
            onSelect={(key) => navigateTransition(key)}
            items={secondaryNavItems.map((item) => {
              const Icon = item.icon
              const badgeKey = getNavItem(item.path)?.badgeKey
              return {
                key: item.path,
                label: (
                  <>
                    <Icon size={14} />
                    {t(item.labelKey)}
                    {item.path === '/inbox' && <NavUnreadBadge />}
                    {badgeKey && <NavBadge badgeKey={badgeKey} />}
                  </>
                ),
              }
            })}
          />
        </div>
        <div className="flex items-center justify-end gap-1.5">
          <GithubEntry variant="top" />
          <SurfaceButton
            onClick={() => navigateTransition('/settings')}
            className={`rounded-lg p-2 transition-all ${
              location.pathname === '/settings'
                ? 'bg-gray-100/80 text-gray-800 dark:bg-white/10 dark:text-gray-100'
                : 'text-gray-400 hover:bg-gray-100/60 hover:text-gray-600 dark:text-gray-400 dark:hover:bg-white/[0.06] dark:hover:text-gray-200'
            }`}
            title={t('nav:settings')}
          >
            <Settings size={17} />
          </SurfaceButton>
          <VersionEntry variant="top" />
        </div>
        </nav>
        )}
        {moreMenu}
          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <UpdatePanel />
          <div className="isolate flex min-h-0 min-w-0 flex-1 bg-[var(--region-nav-solid,var(--region-nav))]">
          {showSidebar && <Sidebar />}
          {children}
          <div className="relative flex min-w-0 flex-1 flex-col overflow-hidden rounded-l-2xl bg-[var(--region-content-solid,var(--region-content))] [box-shadow:var(--glass-shadow)]">
            {mainContent}
          </div>
          </div>
        </div>
      </div>
  )
}
