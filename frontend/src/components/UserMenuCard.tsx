import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useNavigate } from 'react-router-dom'
import { Gauge, Info, Settings, Waypoints } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import BrandMark from './BrandMark'
import { SurfaceButton } from './ui'
import { useAppVersion } from '../hooks/useAppVersion'
import { useUpdateStore } from '../stores/updateStore'
import { useUIStore } from '../stores/uiStore'
import { openRepo } from '../utils/repo'

/** GitHub 标记（lucide 已移除品牌图标，这里内联官方轮廓） */
function GithubMark({ size = 15 }: { size?: number }) {
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27s1.36.09 2 .27c1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.01 8.01 0 0 0 16 8c0-4.42-3.58-8-8-8Z" />
    </svg>
  )
}

export type UserMenuCardVariant = 'top' | 'rail' | 'railList' | 'railIcon'

const CARD_CLASS: Record<UserMenuCardVariant, string> = {
  top: 'flex w-56 items-center gap-2 rounded-lg px-2 py-1.5 text-[13px] font-semibold text-gray-700 transition-all hover:bg-gray-100/60 dark:text-gray-200 dark:hover:bg-white/[0.06]',
  rail: 'flex w-12 shrink-0 flex-col items-center gap-1 rounded-xl py-2 text-[10px] font-medium text-gray-500 transition-all hover:bg-gray-100/80 dark:text-gray-400 dark:hover:bg-white/[0.06]',
  railList: 'flex w-full shrink-0 items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-semibold text-gray-700 transition-all hover:bg-gray-100/80 dark:text-gray-200 dark:hover:bg-white/[0.06]',
  railIcon: 'flex h-10 w-12 shrink-0 items-center justify-center rounded-lg transition-all hover:bg-gray-100/80 dark:hover:bg-white/[0.06]',
}

const AVATAR_CLASS: Record<UserMenuCardVariant, string> = {
  top: 'h-6 w-6',
  rail: 'h-6 w-6',
  railList: 'h-7 w-7',
  railIcon: 'h-8 w-8',
}

const AVATAR_MARK_SIZE: Record<UserMenuCardVariant, number> = {
  top: 16,
  rail: 16,
  railList: 18,
  railIcon: 22,
}

/** 抽屉内的菜单行 */
function MenuRow({ icon, label, hint, onClick }: { icon: ReactNode; label: string; hint?: string; onClick: () => void }) {
  return (
    <SurfaceButton
      role="menuitem"
      onClick={onClick}
      className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-gray-600 transition-colors hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-white/[0.06]"
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[11px] tabular-nums text-gray-400">{hint}</span>}
    </SurfaceButton>
  )
}

/**
 * 用户卡片式应用菜单：头像（品牌图标）+ 应用名 + 齿轮，整行是触发器；
 * 展开时菜单行与卡片长成同一块表面（一体抽屉，无浮空间隙），收纳设置 / 代理服务 /
 * 用量统计 / GitHub / 版本与更新（原先散落在导轨底部的入口）。
 * 抽屉绝对定位：不占导轨流内高度，避免触发导轨紧凑态的高度判定。
 */
export default function UserMenuCard({ variant }: { variant: UserMenuCardVariant }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const appName = useUIStore((state) => state.appName)
  const version = useAppVersion()
  const status = useUpdateStore((s) => s.status)
  const openPanel = useUpdateStore((s) => s.openPanel)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState<{ left?: number; right?: number; top?: number; bottom?: number; width: number } | null>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const drawerRef = useRef<HTMLDivElement>(null)
  const hasUpdate = status === 'available' || status === 'downloading' || status === 'installed'
  const versionLabel = version ? `v${version}` : '…'
  const rowName = variant === 'railList' || variant === 'top'

  // 抽屉 portal 到 body：导轨是滚动容器，流内绝对定位会被裁掉窄轨向右展开的部分
  const toggle = () => {
    if (open) { setOpen(false); return }
    const rect = wrapRef.current?.getBoundingClientRect()
    if (!rect) return
    // 表面含 1px 边框：外扩 1px 让内腔与触发按钮盒子完全重合，展开时卡片行不跳
    setPos(variant === 'top'
      ? { right: window.innerWidth - rect.right - 1, top: rect.top - 1, width: 226 }
      : { left: rect.left - 1, bottom: window.innerHeight - rect.bottom - 1, width: (variant === 'railList' ? rect.width : 192) + 2 })
    setOpen(true)
  }

  useEffect(() => {
    if (!open) return
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (!wrapRef.current?.contains(target) && !drawerRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    // 滚动/缩放后锚点失效，直接收起（与 ContextMenu 同策略）
    const onScroll = () => setOpen(false)
    document.addEventListener('mousedown', onMouseDown)
    document.addEventListener('keydown', onKey)
    document.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onScroll)
    return () => {
      document.removeEventListener('mousedown', onMouseDown)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onScroll)
    }
  }, [open])

  const go = (path: string) => {
    setOpen(false)
    navigate(path)
  }

  const avatar = (size: number, box: string) => (
    <span className={`flex shrink-0 items-center justify-center rounded-full bg-white shadow-sm dark:bg-white/10 ${box}`}>
      <BrandMark size={size} />
    </span>
  )

  // 抽屉底/顶部的卡片行：与流内触发按钮同一套几何（完全重合），点击收起
  const drawerCard = (
    <SurfaceButton
      onClick={() => setOpen(false)}
      className={rowName ? `${CARD_CLASS[variant]} w-full` : 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-semibold text-gray-700 transition-colors hover:bg-gray-100 dark:text-gray-200 dark:hover:bg-white/[0.06]'}
    >
      {avatar(AVATAR_MARK_SIZE[variant], AVATAR_CLASS[variant])}
      <span className="min-w-0 flex-1 truncate text-left">{appName}</span>
      <Settings size={16} className="shrink-0 text-gray-400 dark:text-gray-500" />
    </SurfaceButton>
  )

  const rows = (
    <div role="menu" className="flex flex-col p-1.5">
      <MenuRow icon={<Settings size={14} />} label={t('nav:settings')} onClick={() => go('/settings')} />
      <MenuRow icon={<Waypoints size={14} />} label={t('nav:proxy')} onClick={() => go('/proxy')} />
      <MenuRow icon={<Gauge size={14} />} label={t('nav:usage')} onClick={() => go('/usage')} />
      <MenuRow icon={<GithubMark size={14} />} label={t('nav:github')} onClick={() => { setOpen(false); openRepo() }} />
      <div className="my-1 border-t border-gray-100 dark:border-white/[0.06]" />
      <MenuRow
        icon={<Info size={14} />}
        label={hasUpdate ? t('settings:update.badge') : t('settings:update.viewVersion')}
        hint={versionLabel}
        onClick={() => { setOpen(false); openPanel() }}
      />
    </div>
  )

  return (
    <div ref={wrapRef} className={`relative shrink-0 ${variant === 'railList' ? 'w-full' : ''}`}>
      {open && pos && createPortal(
        <div
          ref={drawerRef}
          style={{ position: 'fixed', left: pos.left, right: pos.right, top: pos.top, bottom: pos.bottom, width: pos.width }}
          className="z-[99999] overflow-hidden rounded-xl border border-gray-200/80 bg-white glass glass-float shadow-lg dark:border-white/[0.08] dark:bg-gray-800"
        >
          {variant === 'top' ? (
            <>
              <div className="border-b border-gray-100 dark:border-white/[0.06]">{drawerCard}</div>
              <div className="animate-drawer-reveal grid">
                <div className="min-h-0 overflow-hidden">{rows}</div>
              </div>
            </>
          ) : (
            <>
              <div className="animate-drawer-reveal grid">
                <div className="min-h-0 overflow-hidden">{rows}</div>
              </div>
              <div className="border-t border-gray-100 dark:border-white/[0.06]">{drawerCard}</div>
            </>
          )}
        </div>,
        document.body,
      )}
      <SurfaceButton
        onClick={toggle}
        title={`${appName} · ${t('nav:appMenu')}`}
        aria-haspopup="menu"
        aria-expanded={open}
        tabIndex={open ? -1 : undefined}
        className={`${CARD_CLASS[variant]} ${open ? 'invisible' : ''}`}
      >
        {avatar(AVATAR_MARK_SIZE[variant], AVATAR_CLASS[variant])}
        {variant !== 'railIcon' && (
          <span className={rowName ? 'min-w-0 flex-1 truncate text-left' : 'max-w-full truncate'}>{appName}</span>
        )}
        {rowName && <Settings size={16} className="shrink-0 text-gray-400 dark:text-gray-500" />}
      </SurfaceButton>
    </div>
  )
}