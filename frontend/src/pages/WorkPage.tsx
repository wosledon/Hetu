import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import { FolderInput, Plus } from 'lucide-react'
import AppLayout from '../components/AppLayout'
import WorkSidebar, { type WorkSidebarHandle } from '../components/work/WorkSidebar'
import ProjectViewMenu from '../components/work/ProjectViewMenu'
import WorkSessionArea from '../components/work/WorkSessionArea'
import { workProjectService, workSessionService } from '../services/workService'
import { onUiAction } from '../services/signalrService'
import type { IWorkProject, IWorkSession } from '../types/work'
import { IconButton, PageContainer, WorkbenchColumn } from '../components/ui'
import { CHAT_COMFORT_WIDTH, readStoredWidth } from '../utils/columnWidth'
import { useUIStore } from '../stores/uiStore'
import { readLastSession, writeLastSession } from '../utils/workLastSession'

const WorkExplorer = lazy(() => import('../components/work/WorkExplorer'))

/** Code 页：左栏项目树（项目下挂编码会话），右侧为会话区与工作面板；主对话与普通对话已各自成页 */
const DEFAULT_RIGHT_WIDTH = 560
const MIN_RIGHT_WIDTH = 320
const MAX_RIGHT_WIDTH = 1200


/** 左栏顶部工具条已并入 WorkbenchColumn 的统一列头（图标 / 标题 / 计数 / 操作）。 */

export default function WorkPage() {
  const { t } = useTranslation('work')
  const queryClient = useQueryClient()
  const [searchParams, setSearchParams] = useSearchParams()
  // 最近一次打开的编码会话：URL 参数优先，裸 /code 时用它兜底
  const [lastSession] = useState(readLastSession)

  // 左栏工具条上的搜索与新建入口（搜索词下发给项目列表，新建交给子组件自己的流程）
  const [projectSearch, setProjectSearch] = useState('')
  const workSidebarRef = useRef<WorkSidebarHandle>(null)

  // —— 项目：项目/会话选择 ——
  const [preferredProject, setPreferredProject] = useState<IWorkProject | null>(null)
  // 显式选中的会话；为空时回落到 URL 上的 session id（切走再回来 / 刷新都能回到同一处）。
  // 用派生而非 effect 回填：effect 里 setState 会多一次渲染，也容易和用户操作打架
  const [chosenSession, setChosenSession] = useState<IWorkSession | null>(null)
  // 草稿态的工作区/分支改动只存内存：记下令牌对应的草稿覆盖，避免被派生草稿冲掉（面板选择失效）
  const [draftOverride, setDraftOverride] = useState<{ token: string | null; session: IWorkSession } | null>(null)
  const setSelectedSession = setChosenSession
  // 跨组件联动：当前打开文件 / 打开文件请求 / 终端命令请求 / 对话上下文注入 / 编辑器插入请求
  const [activeFilePath, setActiveFilePath] = useState<string | null>(null)
  const [openFileRequest, setOpenFileRequest] = useState<{ path: string; nonce: number } | null>(null)
  const [terminalCommandRequest, setTerminalCommandRequest] = useState<{ command: string; nonce: number } | null>(null)
  const [pendingContext, setPendingContext] = useState<{ kind: 'selection'; path: string; text: string; nonce: number } | null>(null)
  const [insertRequest, setInsertRequest] = useState<{ text: string; path?: string; nonce: number } | null>(null)
  // 工作面板默认关闭：只在项目会话中按需从会话头部打开，不常驻右侧
  const [rightCollapsed, setRightCollapsed] = useState(true)
  const [rightWidth, setRightWidth] = useState(DEFAULT_RIGHT_WIDTH)
  // 智能体唤起面板请求（SignalR open_panel）：nonce 保证重复唤起同一面板也会触发
  const [panelRequest, setPanelRequest] = useState<{ panel: string; url?: string; path?: string; nonce: number } | null>(null)
  // PR 面板「交给 Agent 修」：把收集到的反馈插进会话输入框（nonce 保证多次交接都生效）
  const [agentPromptRequest, setAgentPromptRequest] = useState<{ text: string; nonce: number } | null>(null)
  const dragging = useRef<{ startX: number; startWidth: number } | null>(null)

  // 后端主动推的 open_panel：展开工作面板，再由 WorkExplorer 激活对应标签；
  // files 带 path 时改走打开文件请求，让编辑器直接展示该文件
  useEffect(() => onUiAction('open_panel', (payload) => {
    const panel = typeof payload.panel === 'string' ? payload.panel : ''
    if (!panel) return
    const url = typeof payload.url === 'string' ? payload.url : undefined
    const path = typeof payload.path === 'string' ? payload.path : undefined
    setRightCollapsed(false)
    setPanelRequest((prev) => ({ panel, url, path, nonce: (prev?.nonce ?? 0) + 1 }))
    if (panel === 'files' && path) setOpenFileRequest((prev) => ({ path, nonce: (prev?.nonce ?? 0) + 1 }))
  }), [])

  const { data: projects = [] } = useQuery({
    queryKey: ['workProjects'],
    queryFn: workProjectService.getAll,
  })

  // 会话选择只放在组件 state 里：切去别的页面再回来 WorkPage 重挂载，chosenSession 丢光，
  // 用户回到 /code 看到的是空页面（「会话就断了」）。URL 参数优先，其次 sessionStorage 里
  // 最近打开的会话（点导航栏「Code」进来是裸 /code，没有参数）。
  const navStyle = useUIStore((state) => state.navStyle)
  const railWidth = useUIStore((state) => state.railWidth)
  const navCollapsed = useUIStore((state) => state.navCollapsed)
  /** 垂直列表：项目树在导航导轨里，本页不再画项目栏，内容区直接展示对话 */
  const railProjects = navStyle === 'verticalList'

  const urlProject = searchParams.get('project')
  const urlSession = searchParams.get('session')
  // draft 带时间戳令牌：重复点「新会话」也会产生新 URL，草稿重置而非无响应
  const draftToken = searchParams.get('draft')
  // 裸 /code 用最近会话兜底；URL 换了项目时旧会话不跟过去
  const sessionParam = urlSession ?? (urlProject ? (lastSession.projectId === urlProject ? lastSession.sessionId : null) : lastSession.sessionId) ?? null
  const projectParam = urlProject ?? lastSession.projectId ?? null

  // URL 优先（导轨项目树靠改 URL 选择），未显式选择时默认第一个项目
  const selectedProject = projects.find((p) => p.id === projectParam) ?? preferredProject ?? projects[0] ?? null

  const { data: paramSession, isFetched: paramSessionFetched } = useQuery({
    queryKey: ['workSession', sessionParam],
    queryFn: () => workSessionService.getById(sessionParam!),
    enabled: !!sessionParam && chosenSession?.id !== sessionParam,
    retry: false,
  })
  // URL 上的会话可能已在别处删除：查询落空后按「无会话参数」处理，回落到项目最近会话
  const sessionGone = !!sessionParam && paramSessionFetched && !paramSession
  // 垂直列表无项目栏：没带会话参数（或会话已不存在）时直接落到该项目最近一条会话，内容区即对话
  const { data: autoSessions } = useQuery({
    queryKey: ['workSessions', selectedProject?.id, ''],
    queryFn: () => workProjectService.getSessions(selectedProject!.id),
    enabled: railProjects && (!sessionParam || sessionGone) && !draftToken && !!selectedProject,
  })
  const draftSession = useMemo<IWorkSession | null>(() => {
    if (!railProjects || !draftToken || !selectedProject) return null
    const now = new Date().toISOString()
    return {
      id: '',
      projectId: selectedProject.id,
      title: '',
      messageCount: 0,
      permissionMode: 'ask',
      agentMode: 'interactive',
      turnCount: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      createdAt: now,
      updatedAt: now,
    }
  }, [railProjects, draftToken, selectedProject])
  const urlSessionData = paramSession?.id === sessionParam ? paramSession : null
  const chosenForProject = chosenSession?.projectId === selectedProject?.id ? chosenSession : null
  // 草稿优先：否则同项目旧 chosenSession / URL 会话会压住草稿，表现为「点了新会话没反应、旧会话仍选中」
  const selectedSession = draftToken
    ? (draftOverride && draftOverride.token === draftToken ? draftOverride.session : draftSession)
    : (urlSessionData ?? chosenForProject ?? (railProjects ? (!sessionParam || sessionGone ? autoSessions?.[0] ?? null : null) : null))

  /** 同步 URL 上的 project / session，并记进 sessionStorage：刷新与「切走再回来」都回到同一处 */
  const syncSelectionToUrl = (projectId?: string, sessionId?: string) => {
    writeLastSession(projectId, sessionId)
    const params = new URLSearchParams(searchParams)
    if (projectId) params.set('project', projectId)
    if (sessionId) params.set('session', sessionId)
    else params.delete('session')
    params.delete('draft')
    setSearchParams(params, { replace: true })
  }

  const handleSelectProject = (project: IWorkProject) => {
    setPreferredProject(project)
    setSelectedSession((prev) => (prev?.projectId === project.id ? prev : null))
    syncSelectionToUrl(project.id, undefined)
  }

  const handleSelectSession = (session: IWorkSession) => {
    setSelectedSession(session)
    queryClient.invalidateQueries({ queryKey: ['workSessions', session.projectId] })
    syncSelectionToUrl(session.projectId, session.id)
  }

  const handleSessionUpdated = (session: IWorkSession) => {
    setSelectedSession(session)
    setDraftOverride(session.id ? null : { token: draftToken, session })
  }

  const handleSessionCreated = (session: IWorkSession) => {
    queryClient.invalidateQueries({ queryKey: ['workSessions', session.projectId] })
    queryClient.invalidateQueries({ queryKey: ['workProjects'] })
    setSelectedSession(session)
    setDraftOverride(null)
    // 草稿会话落库后补上 URL：此前 id 为空写不进去
    syncSelectionToUrl(session.projectId, session.id)
  }

  /**
   * 新建会话：只放一个「草稿会话」占位（id 为空），真正发第一条消息时才落库，
   * 避免点一下就在侧栏留下一条空会话。
   */
  const handleStartDraftSession = (project: IWorkProject) => {
    const now = new Date().toISOString()
    setPreferredProject(project)
    setSelectedSession({
      id: '',
      projectId: project.id,
      title: '',
      messageCount: 0,
      permissionMode: 'ask',
      agentMode: 'interactive',
      turnCount: 0,
      promptTokens: 0,
      completionTokens: 0,
      cachedTokens: 0,
      totalTokens: 0,
      createdAt: now,
      updatedAt: now,
    })
    const params = new URLSearchParams(searchParams)
    params.set('project', project.id)
    params.delete('session')
    if (railProjects) params.set('draft', String(Date.now()))
    else params.delete('draft')
    setSearchParams(params, { replace: true })
  }

  const requestOpenFile = (path: string) => setOpenFileRequest({ path, nonce: Date.now() })
  const requestRunCommand = (command: string) => setTerminalCommandRequest({ command, nonce: Date.now() })
  const addSelectionContext = (path: string, text: string) =>
    setPendingContext({ kind: 'selection', path, text, nonce: Date.now() })
  const requestInsertText = (text: string) => setInsertRequest({ text, path: undefined, nonce: Date.now() })
  const handoffToAgent = (text: string) => setAgentPromptRequest({ text, nonce: Date.now() })

  const [windowW, setWindowW] = useState(() => window.innerWidth)
  /** 导轨实际占用宽：垂直列表可变（160-360/折叠 64），垂直胶囊 64，顶栏 0 */
  const railW = navStyle === 'verticalList' ? (navCollapsed ? 64 : railWidth) : navStyle === 'vertical' ? 64 : 0
  const panelAvailable = useCallback(() =>
    window.innerWidth - railW - (railProjects ? 0 : readStoredWidth('work-projects', 256, 180, 480)) - CHAT_COMFORT_WIDTH
  , [railW, railProjects])
  /** 空间不足以同时保会话舒适宽 + 面板最小宽时：面板改浮层，不挤占会话区 */
  const panelOverlay = !rightCollapsed && panelAvailable() < MIN_RIGHT_WIDTH

  // 拖拽调整右侧面板宽度
  const onDragStart = useCallback((e: React.MouseEvent) => {
    e.preventDefault()
    dragging.current = {
      startX: e.clientX,
      startWidth: rightWidth,
    }
    document.body.style.cursor = 'col-resize'
    document.body.style.userSelect = 'none'
  }, [rightWidth])

  useEffect(() => {
    const onMove = (e: MouseEvent) => {
      const d = dragging.current
      if (!d) return
      // 手柄是右侧面板左边框：鼠标左移 = 面板变宽，右移 = 变窄
      const delta = e.clientX - d.startX
      const next = d.startWidth - delta
      // 浮层态不挤占会话区，宽度只受自身上下限约束
      const cap = panelOverlay ? MAX_RIGHT_WIDTH : Math.min(MAX_RIGHT_WIDTH, panelAvailable())
      setRightWidth(Math.max(MIN_RIGHT_WIDTH, Math.min(cap, next)))
    }
    const onUp = () => {
      dragging.current = null
      document.body.style.cursor = ''
      document.body.style.userSelect = ''
    }
    window.addEventListener('mousemove', onMove)
    window.addEventListener('mouseup', onUp)
    return () => {
      window.removeEventListener('mousemove', onMove)
      window.removeEventListener('mouseup', onUp)
    }
  }, [panelAvailable, panelOverlay])

  // 窗口过窄时：面板自动收起，宽度钳制在可用空间内，避免对话区被压没
  useEffect(() => {
    const clamp = () => {
      setWindowW(window.innerWidth)
      const available = panelAvailable()
      setRightWidth((w) => available < MIN_RIGHT_WIDTH
        ? Math.max(MIN_RIGHT_WIDTH, Math.min(w, MAX_RIGHT_WIDTH))
        : Math.max(MIN_RIGHT_WIDTH, Math.min(w, Math.max(MIN_RIGHT_WIDTH, available))))
    }
    clamp()
    window.addEventListener('resize', clamp)
    return () => window.removeEventListener('resize', clamp)
  }, [panelAvailable])

  return (
    <AppLayout
      showSidebar={false}
      mainContent={
        <PageContainer variant="fill">
          {/* 左栏：项目树（项目下挂会话），统一工作台骨架（次级栏 256px） */}
          <WorkSessionArea
            key={`${selectedSession?.id || selectedSession?.projectId || 'no-session'}:${draftToken ?? ''}`}
            project={selectedProject ?? undefined}
            session={selectedSession ?? undefined}
            onSessionUpdated={handleSessionUpdated}
            onSessionCreated={handleSessionCreated}
            onStartDraft={() => selectedProject && handleStartDraftSession(selectedProject)}
            activeFilePath={activeFilePath}
            onClearActiveFile={() => setActiveFilePath(null)}
            pendingContext={pendingContext}
            agentPromptRequest={agentPromptRequest}
            onOpenFilePath={requestOpenFile}
            onRunCommand={requestRunCommand}
            onInsertCode={requestInsertText}
            onTogglePanel={() => setRightCollapsed((v) => !v)}
            panelOpen={!rightCollapsed}
          />
          {/* 面板收起时不常驻右侧：只在项目会话内通过会话头部按钮打开 */}
          {!rightCollapsed && (
            <>
              {/* 静止也留一条发丝线标示拖拽位置；浮层态手柄贴在面板左缘 */}
              <div
                onMouseDown={onDragStart}
                className={panelOverlay
                  ? 'absolute bottom-0 top-0 z-30 w-px cursor-col-resize bg-gray-200/80 transition-colors hover:bg-blue-400 dark:bg-white/10 dark:hover:bg-blue-500'
                  : 'group relative w-px shrink-0 cursor-col-resize bg-gray-200/80 transition-colors hover:bg-blue-400 dark:bg-white/10 dark:hover:bg-blue-500'}
                style={panelOverlay ? { right: rightWidth } : undefined}
                title={t('page.dragPanelWidth')}
              >
                <span className="absolute inset-y-0 -left-[3px] w-[7px]" />
              </div>
              <div
                className={panelOverlay ? 'absolute bottom-0 right-0 top-0 z-30 flex flex-col bg-[var(--region-content-solid,var(--region-content))] shadow-2xl' : 'flex shrink-0 flex-col'}
                style={{ width: rightWidth }}
              >
                <Suspense fallback={<div className="flex flex-1 items-center justify-center text-xs text-gray-400">{t('common:loading')}</div>}>
                  <WorkExplorer
                    key={selectedProject?.id}
                    projectId={selectedProject?.id}
                    sessionId={selectedSession?.id}
                    sessionTitle={selectedSession?.title}
                    panelRequest={panelRequest}
                    onActiveFileChange={setActiveFilePath}
                    openFileRequest={openFileRequest}
                    onAddSelectionContext={addSelectionContext}
                    onHandoffToAgent={handoffToAgent}
                    insertRequest={insertRequest}
                    commandRequest={terminalCommandRequest}
                  />
                </Suspense>
              </div>
            </>
          )}
        </PageContainer>
      }
    >
      {!railProjects && (
          <WorkbenchColumn
            role="secondary"
            resizable
            storageKey="work-projects"
            maxWidth={Math.max(180, windowW - railW - CHAT_COMFORT_WIDTH - (rightCollapsed || panelOverlay ? 0 : rightWidth))}
            title={t('page.projectSection')}
            icon={<FolderInput size={14} className="shrink-0 text-gray-400 dark:text-gray-500" />}
            count={projects.length}
            actions={
              <>
                <ProjectViewMenu search={projectSearch} onSearchChange={setProjectSearch} />
                <IconButton
                  label={t('page.newProject')}
                  onClick={() => workSidebarRef.current?.startCreateProject()}
                >
                  <Plus size={15} />
                </IconButton>
              </>
            }
          >
            <WorkSidebar
              ref={workSidebarRef}
              embedded
              search={projectSearch}
              selectedProjectId={selectedProject?.id}
              selectedSessionId={selectedSession?.id}
              onSelectProject={handleSelectProject}
              onSelectSession={handleSelectSession}
              onStartDraftSession={handleStartDraftSession}
              onProjectDeleted={(projectId) => {
                if (preferredProject?.id === projectId) setPreferredProject(null)
                if (selectedSession?.projectId === projectId) setSelectedSession(null)
              }}
              onSessionDeleted={(sessionId) => {
                if (selectedSession?.id === sessionId) {
                  setSelectedSession(null)
                  syncSelectionToUrl(undefined, undefined)
                }
              }}
            />
          </WorkbenchColumn>
      )}
    </AppLayout>
  )
}
