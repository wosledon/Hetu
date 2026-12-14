import { useState, useRef, useCallback } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowDownUp, FolderTree, SlidersHorizontal } from 'lucide-react'
import { ContextMenu, SearchInput, SurfaceButton } from '../ui'
import { useUIStore } from '../../stores/uiStore'
import type { ProjectGroupBy, ProjectSortBy } from '../../stores/uiStore'

/**
 * 项目节的视图选择器：占住左栏标题行上原来搜索按钮的位置。
 * 一级菜单向右展开，内含搜索框；「分组方式 / 排序方式」各自再向右展开二级菜单（带当前值提示）。
 */
export default function ProjectViewMenu({ search, onSearchChange, triggerClassName }: { search: string; onSearchChange: (value: string) => void; triggerClassName?: string }) {
  const { t } = useTranslation('work')
  const [anchor, setAnchor] = useState<{ x: number; y: number } | null>(null)
  const close = useCallback(() => setAnchor(null), [])
  const triggerRef = useRef<HTMLButtonElement>(null)

  const groupBy = useUIStore((state) => state.projectGroupBy)
  const sortBy = useUIStore((state) => state.projectSortBy)
  const setGroupBy = useUIStore((state) => state.setProjectGroupBy)
  const setSortBy = useUIStore((state) => state.setProjectSortBy)

  const groupOptions: Array<[ProjectGroupBy, string]> = [
    ['category', t('sidebar.groupByCategory')],
    ['group', t('sidebar.groupByGroup')],
    ['connection', t('sidebar.groupByConnection')],
    ['none', t('sidebar.groupByNone')],
  ]
  const sortOptions: Array<[ProjectSortBy, string]> = [
    ['manual', t('sidebar.sortByManual')],
    ['name', t('sidebar.sortByName')],
    ['updated', t('sidebar.sortByUpdated')],
    ['sessions', t('sidebar.sortBySessions')],
  ]
  const groupLabel = groupOptions.find(([v]) => v === groupBy)?.[1] ?? ''
  const sortLabel = sortOptions.find(([v]) => v === sortBy)?.[1] ?? ''

  const openPanel = () => {
    const rect = triggerRef.current?.getBoundingClientRect()
    if (rect) setAnchor({ x: rect.left, y: rect.bottom + 4 })
  }

  return (
    <>
      <SurfaceButton
        ref={triggerRef}
        onClick={() => (anchor ? close() : openPanel())}
        title={t('page.projectView')}
        aria-label={t('page.projectView')}
        aria-expanded={!!anchor}
        className={`inline-flex shrink-0 items-center justify-center rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-white/[0.06] dark:hover:text-gray-300 ${
          anchor || search ? 'bg-blue-50 text-blue-600 dark:bg-blue-950/40 dark:text-blue-300' : ''
        } ${triggerClassName ?? ''}`}
      >
        <SlidersHorizontal size={15} />
      </SurfaceButton>
      <ContextMenu
        anchor={anchor}
        onClose={close}
        minWidth={196}
        header={
          <SearchInput
            size="sm"
            autoFocus
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder={t('page.searchProjectsPlaceholder')}
            className="w-full"
          />
        }
        items={[
          {
            key: 'group',
            label: t('page.groupBy'),
            icon: <FolderTree size={14} className="shrink-0 text-gray-400" />,
            hint: groupLabel,
            items: groupOptions.map(([value, label]) => ({
              key: value,
              label,
              checked: groupBy === value,
              onSelect: () => setGroupBy(value),
            })),
          },
          {
            key: 'sort',
            label: t('page.sortBy'),
            icon: <ArrowDownUp size={14} className="shrink-0 text-gray-400" />,
            hint: sortLabel,
            items: sortOptions.map(([value, label]) => ({
              key: value,
              label,
              checked: sortBy === value,
              onSelect: () => setSortBy(value),
            })),
          },
        ]}
      />
    </>
  )
}