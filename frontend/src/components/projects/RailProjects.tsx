import { useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { FolderInput, Plus } from 'lucide-react'
import WorkSidebar, { type WorkSidebarHandle } from '../work/WorkSidebar'
import ProjectViewMenu from '../work/ProjectViewMenu'
import { IconButton } from '../ui'
import { workProjectService, workSessionService } from '../../services/workService'
import { readLastSession, writeLastSession } from '../../utils/workLastSession'

/**
 * 垂直列表导航的项目节：Code 菜单不占导航槽，项目树（项目下挂会话）直接长在动态区下方；
 * 选择走 URL（/code?project&session），Code 页据此直接展示对话，不再重复一栏项目树。
 * 根节点带 data-rail-spacer：导轨紧凑态高度判定忽略本节，剩余高度全给它内部滚动。
 */
export default function RailProjects() {
  const { t } = useTranslation('work')
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const sidebarRef = useRef<WorkSidebarHandle>(null)
  const [search, setSearch] = useState('')
  const { data: projects = [] } = useQuery({ queryKey: ['workProjects'], queryFn: workProjectService.getAll })

  // 无 URL 参数时与 Code 页的自动回落保持一致：最近会话的项目（否则第一个项目）+ 其最近一条会话
  const [lastSession] = useState(readLastSession)
  const urlProject = searchParams.get('project')
  const urlSession = searchParams.get('session')
  const selectedProjectId = urlProject ?? lastSession.projectId ?? projects[0]?.id
  const sessionParam = urlSession ?? (urlProject ? (lastSession.projectId === urlProject ? lastSession.sessionId : null) : lastSession.sessionId) ?? null
  // 与 Code 页同源：URL 会话已删除时按无参数处理，选中态回落到最近会话
  const { data: paramSession, isFetched: paramSessionFetched } = useQuery({
    queryKey: ['workSession', sessionParam],
    queryFn: () => workSessionService.getById(sessionParam!),
    enabled: !!sessionParam,
    retry: false,
  })
  const sessionGone = !!sessionParam && paramSessionFetched && !paramSession
  const draftToken = searchParams.get('draft')
  const { data: autoSessions } = useQuery({
    queryKey: ['workSessions', selectedProjectId, ''],
    queryFn: () => workProjectService.getSessions(selectedProjectId!),
    enabled: (!sessionParam || sessionGone) && !draftToken && !!selectedProjectId,
  })
  // 草稿态不高亮任何会话行
  const selectedSessionId = draftToken ? undefined : ((sessionParam && !sessionGone ? sessionParam : undefined) ?? autoSessions?.[0]?.id)

  const go = (projectId: string, sessionId?: string, draft?: boolean) => {
    writeLastSession(projectId, sessionId)
    const params = new URLSearchParams()
    params.set('project', projectId)
    if (sessionId) params.set('session', sessionId)
    if (draft) params.set('draft', String(Date.now()))
    navigate(`/code?${params.toString()}`)
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-rail-spacer="">
      {/* 与导航项同一左网格：px-3 + 16px 图标 + gap-2.5，图标/标题/右缘都对齐菜单列 */}
      <div className="flex shrink-0 items-center gap-2.5 px-3 pb-1">
        <FolderInput size={16} className="shrink-0 text-gray-400 dark:text-gray-500" />
        <span className="min-w-0 truncate text-[12px] font-semibold text-gray-500 dark:text-gray-400">
          {t('page.projectSection')}
        </span>
        <span className="shrink-0 text-[11px] tabular-nums text-gray-400 dark:text-gray-500">{projects.length}</span>
        <span className="min-w-0 flex-1" />
        {/* 行尾两个图标按钮自成一组收紧间距（同 WorkbenchColumn actions），不吃标题行的 gap-2.5 */}
        <div className="flex shrink-0 items-center gap-0.5">
          <ProjectViewMenu search={search} onSearchChange={setSearch} triggerClassName="h-6 w-6 rounded-md p-0" />
          <IconButton size="tiny" label={t('page.newProject')} onClick={() => sidebarRef.current?.startCreateProject()}>
            <Plus size={13} />
          </IconButton>
        </div>
      </div>
      <WorkSidebar
        ref={sidebarRef}
        embedded
        search={search}
        selectedProjectId={selectedProjectId}
        selectedSessionId={selectedSessionId}
        onSelectProject={(project) => go(project.id)}
        onSelectSession={(session) => go(session.projectId, session.id)}
        onStartDraftSession={(project) => go(project.id, undefined, true)}
        onProjectDeleted={(projectId) => {
          queryClient.invalidateQueries({ queryKey: ['workProjects'] })
          queryClient.invalidateQueries({ queryKey: ['workSessions'] })
          if (selectedProjectId === projectId) navigate('/code', { replace: true })
        }}
        onSessionDeleted={(sessionId) => {
          queryClient.invalidateQueries({ queryKey: ['workSessions'] })
          if (selectedSessionId === sessionId && selectedProjectId) {
            navigate(`/code?project=${selectedProjectId}`, { replace: true })
          }
        }}
      />
    </div>
  )
}