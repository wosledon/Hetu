import { useState, useEffect, useRef, useCallback, useMemo, lazy, Suspense } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation } from '@tanstack/react-query'
import {
  Network, RotateCcw, Sparkles, Trash2, X, ZoomIn, ZoomOut, Lightbulb, Code, Building, Brain, Box, Tag, Loader2, Check, FolderOpen, FileText, BookText, } from 'lucide-react'
import AppLayout from '../components/AppLayout'
// 笔记预览用的 Markdown 渲染链（react-markdown + katex + mermaid 等）非常重，
// 只有打开预览弹窗才需要：懒加载，别让它拖慢图谱页首屏
const ThemedMarkdown = lazy(() => import('../components/ThemedMarkdown'))
import { graphService } from '../services/graphService'
import { noteService } from '../services/noteService'
import i18n from '../i18n'
import type { IGraphEntity, IGraphRelation, INote, IExtractGraphResult } from '../types'
import { Button, IconButton, Modal, PageContainer, SearchInput, TreeRow, SurfaceButton } from '../components/ui'

const ENTITY_COLORS: Record<string, string> = {
  concept: '#6366f1',
  person: '#10b981',
  organization: '#f59e0b',
  technology: '#3b82f6',
  project: '#ef4444',
  custom: '#8b5cf6',
}

const RELATION_LABEL_KEYS: Record<string, string> = {
  belong_to: 'knowledge:graph.relationTypes.belongTo',
  related_to: 'knowledge:graph.relationTypes.relatedTo',
  depends_on: 'knowledge:graph.relationTypes.dependsOn',
  contains: 'knowledge:graph.relationTypes.contains',
  compared_with: 'knowledge:graph.relationTypes.comparedWith',
  custom: 'knowledge:graph.relationTypes.custom',
}

const ENTITY_TYPE_LABEL_KEYS: Record<string, string> = {
  concept: 'knowledge:graph.entityTypes.concept',
  person: 'knowledge:graph.entityTypes.person',
  organization: 'knowledge:graph.entityTypes.organization',
  technology: 'knowledge:graph.entityTypes.technology',
  project: 'knowledge:graph.entityTypes.project',
  custom: 'knowledge:graph.entityTypes.custom',
}

const relationLabel = (type: string): string => {
  const key = RELATION_LABEL_KEYS[type]
  return key ? i18n.t(key) : type
}

const entityTypeLabel = (type: string): string => {
  const key = ENTITY_TYPE_LABEL_KEYS[type]
  return key ? i18n.t(key) : type
}

const ENTITY_ICONS: Record<string, React.ElementType> = {
  concept: Lightbulb,
  technology: Code,
  tech: Code,
  organization: Building,
  person: Brain,
  project: Box,
  custom: Tag,
}

interface NodePosition {
  id: string
  x: number
  y: number
  vx: number
  vy: number
}

interface DragState { id: string | null; x: number; y: number }

// Obsidian 风格：节点半径按连接数增长，但整体保持小巧
const nodeRadius = (e: IGraphEntity) => Math.min(14, 4.5 + Math.sqrt(Math.max(0, e.relationCount)) * 2.4)

const hexToRgb = (hex: string) => {
  const v = (s: string) => { const n = parseInt(s, 16); return Number.isNaN(n) ? 0 : n }
  return { r: v(hex.slice(1, 3)), g: v(hex.slice(3, 5)), b: v(hex.slice(5, 7)) }
}

// --- Force-directed layout hook ---
function useForceLayout(
  entities: IGraphEntity[],
  relations: IGraphRelation[],
  width: number,
  height: number,
  layoutKey: number,
  dragRef: React.RefObject<DragState>,
  wakeKey: number,
  onSettle?: (nodes: NodePosition[]) => void,
) {
  const [positions, setPositions] = useState<NodePosition[]>([])
  const positionsRef = useRef<NodePosition[]>([])
  const frameRef = useRef<number>(0)
  const initializedRef = useRef(false)
  const prevLayoutKeyRef = useRef(layoutKey)
  const onSettleRef = useRef(onSettle)
  useEffect(() => { onSettleRef.current = onSettle })

  useEffect(() => {
    if (entities.length === 0) {
      positionsRef.current = []
      initializedRef.current = false
      // 空图清空也走帧回调发布，与模拟的终态发布同一节奏，不在 effect 里同步 setState
      frameRef.current = requestAnimationFrame(() => setPositions((prev) => (prev.length === 0 ? prev : [])))
      return () => cancelAnimationFrame(frameRef.current)
    }

    // 当 layoutKey 变化时，重新初始化布局
    if (prevLayoutKeyRef.current !== layoutKey) {
      initializedRef.current = false
      prevLayoutKeyRef.current = layoutKey
    }

    const cx = width / 2
    const cy = height / 2
    // 新增节点（非整图重排）的落点半径：沿用旧环形参数即可，力上限已兜底
    const radius = Math.min(width, height) * 0.3
    // 单步位移上限：见下方位置积分处的注释
    const maxStep = 30

    let nodes: NodePosition[]
    if (!initializedRef.current) {
      // 初始布局用黄金角螺旋均匀铺开，不用固定半径圆环：圆环的间距随节点数反比
      // 收缩（400+ 节点时间距只有几像素），排斥力（4200/d²）会把整图在一两帧内
      // 掀到画布边界并钳死——加载动画不可见，终局也是糊在边缘的乱环。
      // 螺旋按 sqrt(i/n) 分布半径，间距与节点数无关，布局从内向外平滑展开。
      const goldenAngle = Math.PI * (3 - Math.sqrt(5))
      const initRadius = Math.min(width, height) * 0.35
      nodes = entities.map((e, i) => {
        const r = initRadius * Math.sqrt((i + 0.5) / entities.length)
        const a = i * goldenAngle
        return {
          id: e.id,
          x: cx + r * Math.cos(a),
          y: cy + r * Math.sin(a),
          vx: 0,
          vy: 0,
        }
      })
      initializedRef.current = true
    } else {
      const existing = new Map(positionsRef.current.map(p => [p.id, p]))
      nodes = entities.map((e) => {
        const prev = existing.get(e.id)
        if (prev) return { ...prev }
        const angle = Math.random() * 2 * Math.PI
        return {
          id: e.id,
          x: cx + radius * Math.cos(angle),
          y: cy + radius * Math.sin(angle),
          vx: 0,
          vy: 0,
        }
      })
    }

    // 拖拽中的节点：以最新拖拽坐标为准
    if (dragRef.current.id) {
      const dragNode = nodes.find(n => n.id === dragRef.current.id)
      if (dragNode) { dragNode.x = dragRef.current.x; dragNode.y = dragRef.current.y }
    }

    // 空图不需要物理布局：不启动 rAF。否则挂载后会空转数百帧，每帧重绘引闪
    // （GPU 合成下连带 backdrop-filter 的导轨一起抖）。
    if (nodes.length === 0) {
      onSettleRef.current?.(nodes)
      return
    }

    let iteration = 0
    let alpha = 1
    // 连续静止计数：位移不可见若干迭代即判定收敛，别让用户对着静止画面干等
    let stillCount = 0
    // 根据节点数量动态调整迭代次数
    const nodeCount = nodes.length
    // 动画时长由冷却 schedule 决定：alpha 从 1 衰减到 0.015 需要 targetIterations 次
    // 迭代，3 步/帧下大图（n>100）约 500 次 ≈ 3 秒，小图约 360 次 ≈ 2 秒——
    // 展开、聚簇、微调全程可见；再靠下方连续静止早退及时收尾，不会空转。
    const targetIterations = Math.max(200, nodeCount > 100 ? 500 : 360)
    // d3-force 式冷却：力随 alpha 衰减，布局平滑收敛而非生硬停摆
    const alphaDecay = 1 - Math.pow(0.015, 1 / targetIterations)
    // 硬上限兜底：正常由 alpha<0.015 退出，异常情况不至于无限跑
    const maxIterations = targetIterations * 3
    const velocityDecay = 0.6
    // 布局密度：排斥力按节点规模给足（400+ 节点时默认值会把图挤成毛球），
    // 链接吸引与向心拉扯相应减弱，让聚簇之间留出空隙；收敛后由适配视图整体缩放
    const repulsion = 12600
    const maxRepulsion = 180
    const attraction = 0.01
    const centerPull = 0.012

    const simulate = () => {
      // 每帧时间预算内多跑几步迭代，但限制步数：步数太多一帧就收敛完，
      // 进入时的扩散动画直接瞬移；3 步/帧兼顾动画可见与重绘窗口缩短
      const deadline = performance.now() + 6
      let steps = 0
      do {
        steps++
      if (iteration >= maxIterations || alpha < 0.015) {
        // 终态发布：仅此一处让 React 拿到收敛后的坐标
        setPositions([...nodes])
        onSettleRef.current?.(nodes)
        return
      }

      // Pre-build node map for O(1) lookups during relation processing
      const nodeMap = new Map<string, NodePosition>()
      for (const n of nodes) nodeMap.set(n.id, n)

      // 优化：使用网格分割近似计算排斥力（Barnes-Hut 简化版）
      // 对于大量节点，远处节点的影响可以近似处理
      const gridSize = 200
      const grid = new Map<string, NodePosition[]>()
      
      for (const node of nodes) {
        const gx = Math.floor(node.x / gridSize)
        const gy = Math.floor(node.y / gridSize)
        const key = `${gx},${gy}`
        if (!grid.has(key)) grid.set(key, [])
        grid.get(key)!.push(node)
      }

      for (let i = 0; i < nodes.length; i++) {
        let fx = 0, fy = 0
        const node = nodes[i]
        const gx = Math.floor(node.x / gridSize)
        const gy = Math.floor(node.y / gridSize)

        // 只计算周围 3x3 网格内的排斥力
        for (let dx = -1; dx <= 1; dx++) {
          for (let dy = -1; dy <= 1; dy++) {
            const key = `${gx + dx},${gy + dy}`
            const cellNodes = grid.get(key)
            if (!cellNodes) continue

            for (const other of cellNodes) {
              if (other === node) continue
              const ddx = node.x - other.x
              const ddy = node.y - other.y
              const dist = Math.sqrt(ddx * ddx + ddy * ddy) || 1
              // 单对排斥力封顶：距离过近时 repulsion/d² 会爆掉（重叠节点每步被推几百像素），
              // 封顶后最紧邻也就 maxRepulsion，配合单步位移上限保证布局是平滑展开而非掀翻
              const force = Math.min(repulsion / (dist * dist), maxRepulsion)
              fx += (ddx / dist) * force
              fy += (ddy / dist) * force
            }
          }
        }

        fx += (cx - node.x) * centerPull
        fy += (cy - node.y) * centerPull
        fx *= alpha
        fy *= alpha

        node.vx = (node.vx + fx) * velocityDecay
        node.vy = (node.vy + fy) * velocityDecay
      }

      for (const rel of relations) {
        const source = nodeMap.get(rel.sourceEntityId)
        const target = nodeMap.get(rel.targetEntityId)
        if (!source || !target) continue

        const dx = target.x - source.x
        const dy = target.y - source.y
        const dist = Math.sqrt(dx * dx + dy * dy) || 1
        const force = dist * attraction * alpha

        source.vx += (dx / dist) * force
        source.vy += (dy / dist) * force
        target.vx -= (dx / dist) * force
        target.vy -= (dy / dist) * force
      }

      for (const node of nodes) {
        if (dragRef.current.id === node.id) {
          node.x = dragRef.current.x; node.y = dragRef.current.y
          node.vx = 0; node.vy = 0
          continue
        }
        // 单步位移上限：速度再大也不瞬移（否则大图一帧就掀到边界，动画全程不可见）
        const speed = Math.hypot(node.vx, node.vy)
        if (speed > maxStep) {
          node.vx = node.vx / speed * maxStep
          node.vy = node.vy / speed * maxStep
        }
        node.x += node.vx
        node.y += node.vy
        // 边界放宽到画布的 2 倍：布局按自身密度自然展开（400+ 节点时需要比视口
        // 更大的面积才不挤成毛球），收敛后由适配视图整体缩放回画面；2 倍上限只兜
        // 病态漂移，正常聚簇（展开半径 ~1.5 倍画布）不会被钳回
        node.x = Math.max(cx - width, Math.min(cx + width, node.x))
        node.y = Math.max(cy - height, Math.min(cy + height, node.y))
      }

      // 收敛早退：每节点位移已不可见且持续若干迭代 → 直接定稿进入适配视图，
      // 否则已平衡的布局（小图 / 单簇图）会空转满 200+ 迭代，首屏几秒静止像卡死
      let maxDisp = 0
      for (const node of nodes) {
        const d = Math.abs(node.vx) + Math.abs(node.vy)
        if (d > maxDisp) maxDisp = d
      }
      stillCount = maxDisp < 0.05 ? stillCount + 1 : 0
      if (iteration > 5 && stillCount >= 8) {
        setPositions([...nodes])
        onSettleRef.current?.(nodes)
        return
      }

      iteration++
      alpha += alphaDecay * (0 - alpha)
      positionsRef.current = nodes

      // 只在首帧发布一次：渲染器的 Map 与模拟共享同一批节点对象，之后坐标变化
      // 实时可见（按需绘制靠位置指纹跟随），无需整页重渲染跟着跑——大图每秒十几次
      // 的重渲染会把帧预算吃掉，布局动画掉帧。终态在退出处发布。
      if (iteration === 1) setPositions([...nodes])
      } while (steps < 3 && iteration < maxIterations && alpha >= 0.015 && performance.now() < deadline)

      if (iteration < maxIterations && alpha >= 0.015) {
        frameRef.current = requestAnimationFrame(simulate)
      } else {
        // 循环条件耗尽（冷却到底 / 迭代上限）但从底部退出：顶部的终止检查还没轮到，
        // 必须在这里补一次终态发布——否则模拟静默冻结，settle 回调（适配视图）永不触发，
        // 画面停在密集的半路状态（强排斥下图节点持续微抖，不走静止早退，必踩此路径）
        setPositions([...nodes])
        onSettleRef.current?.(nodes)
      }
    }

    frameRef.current = requestAnimationFrame(simulate)
    return () => cancelAnimationFrame(frameRef.current)
  }, [entities, relations, width, height, layoutKey, wakeKey, dragRef])

  const setNodePosition = useCallback((id: string, x: number, y: number) => {
    const p = positionsRef.current.find(n => n.id === id)
    if (p) { p.x = x; p.y = y; p.vx = 0; p.vy = 0 }
  }, [])

  return { positions, setNodePosition }
}

// --- Canvas renderer hook: draws graph directly on <canvas> via requestAnimationFrame ---
interface CanvasRendererOptions {
  zoom: number
  pan: { x: number; y: number }
  selectedEntityId: string | null
  externalHoverId: string | null
  onSelectEntity: (id: string) => void
  onDeleteRelation: (id: string) => void
  onDeselect: () => void
  onPanChange: (pan: { x: number; y: number }) => void
  onZoomChange: (zoom: number) => void
  onWakeSimulation: () => void
  setNodePosition: (id: string, x: number, y: number) => void
  dragRef: React.RefObject<DragState>
}

function useCanvasRenderer(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  entities: IGraphEntity[],
  relations: IGraphRelation[],
  positions: NodePosition[],
  options: CanvasRendererOptions,
) {
  const { zoom, pan, selectedEntityId, onSelectEntity, onDeleteRelation, onDeselect, onPanChange, onZoomChange, onWakeSimulation, setNodePosition, externalHoverId } = options
  const animationRef = useRef<number>(0)
  // 唤醒按需绘制循环（状态/交互变更后补一帧）；循环静止时挂起，见下方 Render loop
  const kickRef = useRef<(() => void) | null>(null)
  const hoveredIdRef = useRef<string | null>(null)
  const externalHoverRef = useRef(externalHoverId)
  useEffect(() => { externalHoverRef.current = externalHoverId; kickRef.current?.() }, [externalHoverId])

  // 平滑显示变换：逻辑值由 props 驱动，展示值逐帧收敛，缩放与平移更顺滑
  const dispZoomRef = useRef(zoom)
  const dispPanRef = useRef(pan)
  // 「适配视图 / 居中实体」的大跨度补间用合成器驱动的 CSS 变换：冻结画布位图、
  // 只变换图层，不逐帧重绘（逐帧重绘的补间在弱 GPU / 低刷新环境会明显掉帧），
  // 结束时一次重绘定格到目标视图。
  const viewTweenRef = useRef<Animation | null>(null)
  const tweenActiveRef = useRef(false)
  const pendingFinalDrawRef = useRef(false)
  // 补间收尾看门狗：不依赖 WAAPI 的 finished promise（个别 webview 不落），
  // 到点强制交接重绘，否则补间挂起会把画布永久冻住
  const tweenWatchdogRef = useRef<number | null>(null)

  // Keep refs in sync with latest props for the render loop (avoids stale closures)
  const posMapRef = useRef<Map<string, NodePosition>>(new Map())
  useEffect(() => { posMapRef.current = new Map(positions.map(p => [p.id, p])); kickRef.current?.() }, [positions])

  const entityMapRef = useRef<Map<string, IGraphEntity>>(new Map())
  useEffect(() => { entityMapRef.current = new Map(entities.map(e => [e.id, e])); kickRef.current?.() }, [entities])

  const relationsRef = useRef(relations)
  useEffect(() => { relationsRef.current = relations; kickRef.current?.() }, [relations])

  const zoomRef = useRef(zoom), panRef = useRef(pan), selectedRef = useRef(selectedEntityId)
  useEffect(() => { zoomRef.current = zoom; kickRef.current?.() }, [zoom])
  useEffect(() => { panRef.current = pan; kickRef.current?.() }, [pan])
  useEffect(() => { selectedRef.current = selectedEntityId; kickRef.current?.() }, [selectedEntityId])

  const callbacksRef = useRef({ onSelectEntity, onDeleteRelation, onDeselect, onPanChange, onZoomChange, onWakeSimulation, setNodePosition })
  useEffect(() => { callbacksRef.current = { onSelectEntity, onDeleteRelation, onDeselect, onPanChange, onZoomChange, onWakeSimulation, setNodePosition } })

  // 当前画布位图实际绘制时用的视图（变换补间期间位图冻结，disp 已是目标值）
  const bufferViewRef = useRef({ pan: { x: pan.x, y: pan.y }, zoom })

  // 打断补间：把当前视觉冻结进行内样式，交给下一次重绘交接（不闪）
  const cancelTween = useCallback(() => {
    if (tweenWatchdogRef.current !== null) {
      window.clearTimeout(tweenWatchdogRef.current)
      tweenWatchdogRef.current = null
    }
    const anim = viewTweenRef.current
    if (!anim) return
    try { anim.commitStyles() } catch { /* 未开始的动画没有可固化的样式 */ }
    anim.cancel()
    viewTweenRef.current = null
    tweenActiveRef.current = false
    pendingFinalDrawRef.current = true
    kickRef.current?.()
  }, [])

  // 合成器补间：把「位图视图 → 目标视图」的变换用 CSS transform 演完，期间不重绘画布；
  // 任何帧率下都顺滑（逐帧重绘的补间在弱 GPU / 低刷新环境会明显掉帧）。
  // 结束后由 pendingFinalDraw 交接：同一次绘制里撤掉变换并按目标视图定格。
  const startViewTween = useCallback((toPan: { x: number; y: number }, toZoom: number, dur: number) => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (tweenWatchdogRef.current !== null) {
      window.clearTimeout(tweenWatchdogRef.current)
      tweenWatchdogRef.current = null
    }
    const prev = viewTweenRef.current
    if (prev) {
      // 续接：先把当前视觉固化进 style，新补间从这里出发，不跳变
      try { prev.commitStyles() } catch { /* ignore */ }
      prev.cancel()
      viewTweenRef.current = null
    }
    pendingFinalDrawRef.current = false
    const bv = bufferViewRef.current
    const k = toZoom / (bv.zoom || 1)
    const fromTransform = canvas.style.transform || 'none'
    const tx = toPan.x - k * bv.pan.x
    const ty = toPan.y - k * bv.pan.y
    dispZoomRef.current = toZoom
    dispPanRef.current = { x: toPan.x, y: toPan.y }
    tweenActiveRef.current = true
    canvas.style.transformOrigin = '0 0'
    const anim = canvas.animate(
      [{ transform: fromTransform }, { transform: `translate(${tx}px, ${ty}px) scale(${k})` }],
      { duration: dur, easing: 'cubic-bezier(0.33, 1, 0.68, 1)', fill: 'forwards' },
    )
    viewTweenRef.current = anim
    // 收尾用看门狗定时器而不是 anim.finished：个别 webview 的 WAAPI promise 不落，
    // 挂起会把画布永久冻在变换态；到点强制交接（被 cancel/替换时定时器已清）
    tweenWatchdogRef.current = window.setTimeout(() => {
      tweenWatchdogRef.current = null
      if (viewTweenRef.current !== anim) return
      tweenActiveRef.current = false
      pendingFinalDrawRef.current = true
      kickRef.current?.()
    }, dur + 80)
  }, [canvasRef])

  // --- Render loop ---
  // 按需绘制：补间/收敛/内容变更期间逐帧续期，静止即休眠，由 kickRef 唤醒。
  // 不能空转 rAF——每帧重绘会让合成器每帧重合成，GPU 合成下带 backdrop-filter 的
  // 导轨/导航条会肉眼可见地闪（图谱页独有的闪就来自这里），也白烧 CPU。
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let dirty = true
    // 位置指纹：节点坐标每帧被物理模拟/拖拽直接改写（共享同一批对象），
    // 指纹变化即内容在动，需要重绘。
    let lastSig = Number.NaN
    // 重绘节流：大图（400+ 节点 / 600+ 边 + 标签）一帧全量绘制要几毫秒，
    // 高刷屏上 144fps 逐帧重绘会把帧预算吃光——物理模拟每帧只跑 1 步，
    // 500 迭代要爬 30 秒。节流到约 60fps：动画依旧顺滑，模拟拿回帧预算。
    let lastDrawAt = 0
    const textWidthCache = new Map<string, number>()

    const draw = (now = 0) => {
      // 补间收尾交接：撤掉变换并强制定格重绘
      let force = false
      if (pendingFinalDrawRef.current) {
        pendingFinalDrawRef.current = false
        viewTweenRef.current?.cancel()
        viewTweenRef.current = null
        canvas.style.transform = ''
        force = true
      }
      // 展示变换：每帧向逻辑值收敛（快收敛时吸附，避免渐近尾巴永不归零）；
      // 适配视图 / 居中实体的大跨度补间由合成器 CSS 变换承担，不走这里
      const dz = zoomRef.current - dispZoomRef.current
      const dx = panRef.current.x - dispPanRef.current.x
      const dy = panRef.current.y - dispPanRef.current.y
      if (Math.abs(dz) < 0.005 && Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
        dispZoomRef.current = zoomRef.current
        dispPanRef.current = { x: panRef.current.x, y: panRef.current.y }
      } else {
        dispZoomRef.current += dz * 0.22
        dispPanRef.current.x += dx * 0.22
        dispPanRef.current.y += dy * 0.22
      }
      // 心跳判定：内容有变化（节点移动 / 收敛中 / 有状态变更 / 补间交接）才真正重绘。
      // 心跳本身永不间断——帧链休眠后 webview 会降频/加唤醒延迟，表现为整体卡顿；
      // 而空转的判定不做任何绘制，不会引闪（玻璃材质也已无 backdrop-filter）。
      let sig = 0
      for (const np of posMapRef.current.values()) sig += np.x * 31 + np.y
      const moved = sig !== lastSig
      lastSig = sig
      const animating =
        Math.abs(dispZoomRef.current - zoomRef.current) > 0.005 ||
        Math.abs(dispPanRef.current.x - panRef.current.x) > 0.5 ||
        Math.abs(dispPanRef.current.y - panRef.current.y) > 0.5
      const need = dirty || moved || animating || force
      dirty = false
      // 节流：距上次重绘不足 16ms 就跳过本次绘制（心跳判定继续跑，不打断帧链）
      if (need && !tweenActiveRef.current && now - lastDrawAt < 16) {
        animationRef.current = requestAnimationFrame(draw)
        return
      }
      if (!need || tweenActiveRef.current) {
        animationRef.current = requestAnimationFrame(draw)
        return
      }
      lastDrawAt = now
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      // Always keep canvas buffer in sync with CSS layout
      const targetW = Math.round(rect.width * dpr)
      const targetH = Math.round(rect.height * dpr)
      if (rect.width > 0 && rect.height > 0 && (canvas.width !== targetW || canvas.height !== targetH)) {
        canvas.width = targetW
        canvas.height = targetH
        // 设 width 会重置变换矩阵；基准态是 dpr 缩放（与 ResizeObserver 的 resize 一致）
        ctx.scale(dpr, dpr)
      }
      const w = canvas.width / dpr, h = canvas.height / dpr
      const z = dispZoomRef.current, p = dispPanRef.current
      const selId = selectedRef.current
      const posMap = posMapRef.current, emap = entityMapRef.current, rels = relationsRef.current

      ctx.save()
      ctx.clearRect(0, 0, w, h)
      if (posMap.size === 0) {
        ctx.restore()
        animationRef.current = requestAnimationFrame(draw)
        return
      }

      ctx.translate(p.x, p.y)
      ctx.scale(z, z)

      const isDark = document.documentElement.classList.contains('dark')

      // 悬停高亮（画布内悬停优先，其次侧栏联动）：计算邻居集合，其余节点/连线淡化
      const hovered = hoveredIdRef.current ?? externalHoverRef.current
      const hoverSet = new Set<string>()
      if (hovered) {
        hoverSet.add(hovered)
        for (const rel of rels) {
          if (rel.sourceEntityId === hovered) hoverSet.add(rel.targetEntityId)
          if (rel.targetEntityId === hovered) hoverSet.add(rel.sourceEntityId)
        }
      }

      // --- Draw relations:细线、微弯、无箭头无文字标签（Obsidian 风格） ---
      for (const rel of rels) {
        const src = posMap.get(rel.sourceEntityId), tgt = posMap.get(rel.targetEntityId)
        if (!src || !tgt) continue
        const sEnt = emap.get(rel.sourceEntityId), tEnt = emap.get(rel.targetEntityId)
        const sR = sEnt ? nodeRadius(sEnt) : 5
        const tR = tEnt ? nodeRadius(tEnt) : 5
        const dx = tgt.x - src.x, dy = tgt.y - src.y
        const dist = Math.sqrt(dx * dx + dy * dy) || 1
        const ux = dx / dist, uy = dy / dist
        const x1 = src.x + ux * sR, y1 = src.y + uy * sR
        const x2 = tgt.x - ux * (tR + 2), y2 = tgt.y - uy * (tR + 2)

        // 轻微弯曲，避免直线网格感
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2
        const nx = -(y2 - y1), ny = (x2 - x1)
        const nl = Math.sqrt(nx * nx + ny * ny) || 1
        const bend = Math.min(28, dist * 0.07)
        const cx = mx + (nx / nl) * bend, cy = my + (ny / nl) * bend

        const touched = hovered !== null && (rel.sourceEntityId === hovered || rel.targetEntityId === hovered)
        ctx.beginPath()
        ctx.moveTo(x1, y1)
        ctx.quadraticCurveTo(cx, cy, x2, y2)
        if (touched) {
          ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.6)' : 'rgba(100,116,139,0.6)'
          ctx.lineWidth = 1.4 / z
        } else if (hovered) {
          ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.05)' : 'rgba(148,163,184,0.07)'
          ctx.lineWidth = 1 / z
        } else {
          ctx.strokeStyle = isDark ? 'rgba(148,163,184,0.2)' : 'rgba(148,163,184,0.32)'
          ctx.lineWidth = 1 / z
        }
        ctx.stroke()
      }

      // --- Draw entities:小圆点 + 柔光晕 ---
      for (const entity of entities) {
        const pos = posMap.get(entity.id); if (!pos) continue
        const color = ENTITY_COLORS[entity.type] || ENTITY_COLORS.custom
        const rgb = hexToRgb(color)
        const isSel = selId === entity.id
        const isHov = hovered === entity.id
        const isNeighbor = hovered !== null && !isHov && hoverSet.has(entity.id)
        const dimmed = hovered !== null && !hoverSet.has(entity.id)
        const r = nodeRadius(entity)
        const rr = isSel || isHov ? r * 1.2 : r

        ctx.save()
        if (dimmed) ctx.globalAlpha = 0.18

        // 柔光晕
        const halo = ctx.createRadialGradient(pos.x, pos.y, rr * 0.9, pos.x, pos.y, rr * 2.8)
        const haloAlpha = isSel || isHov ? 0.5 : isNeighbor ? 0.4 : 0.26
        halo.addColorStop(0, `rgba(${rgb.r},${rgb.g},${rgb.b},${haloAlpha})`)
        halo.addColorStop(1, `rgba(${rgb.r},${rgb.g},${rgb.b},0)`)
        ctx.fillStyle = halo
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr * 2.8, 0, Math.PI * 2); ctx.fill()

        // 核心圆点：纯色填充，选中/悬停/邻居加描边
        ctx.beginPath(); ctx.arc(pos.x, pos.y, rr, 0, Math.PI * 2)
        ctx.fillStyle = color; ctx.fill()
        if (isSel || isHov || isNeighbor) {
          ctx.lineWidth = (isSel || isHov ? 2 : 1.2) / z
          ctx.strokeStyle = isDark ? 'rgba(15,23,42,0.9)' : 'rgba(255,255,255,0.95)'
          ctx.stroke()
        }
        ctx.restore()
      }

      // --- Labels:节点下方完整名称，防重叠剔除（悬停/选中/高度数节点优先） ---
      const labelCandidates: { entity: IGraphEntity; pos: NodePosition; rr: number; isSel: boolean; isHov: boolean }[] = []
      for (const entity of entities) {
        const pos = posMap.get(entity.id); if (!pos) continue
        const isSel = selId === entity.id
        const isHov = hovered === entity.id
        const dimmed = hovered !== null && !hoverSet.has(entity.id)
        if (dimmed) continue
        if (!(z >= 0.45 || isSel || isHov)) continue
        const r = nodeRadius(entity)
        const rr = isSel || isHov ? r * 1.2 : r
        labelCandidates.push({ entity, pos, rr, isSel, isHov })
      }
      labelCandidates.sort((a, b) => {
        const wa = (a.isSel ? 2 : 0) + (a.isHov ? 2 : 0) + a.entity.relationCount / 100
        const wb = (b.isSel ? 2 : 0) + (b.isHov ? 2 : 0) + b.entity.relationCount / 100
        return wb - wa
      })
      const placed: { x1: number; y1: number; x2: number; y2: number }[] = []
      for (const c of labelCandidates) {
        const fsc = Math.max(10, 11.5 / z)
        const font = `${c.isSel || c.isHov ? 600 : 400} ${fsc}px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif`
        ctx.font = font
        // 文本宽度只与字体/内容有关，缓存避免每帧每标签做一次文本塑形
        const cacheKey = `${font}|${c.entity.name}`
        let textW = textWidthCache.get(cacheKey)
        if (textW === undefined) {
          textW = ctx.measureText(c.entity.name).width
          textWidthCache.set(cacheKey, textW)
        }
        const tw = textW * z
        const sx = c.pos.x * z + p.x, sy = c.pos.y * z + p.y
        const ly = sy + c.rr * z + 5
        const lh = fsc * z
        const rect = { x1: sx - tw / 2 - 3, x2: sx + tw / 2 + 3, y1: ly - 2, y2: ly + lh + 2 }
        if (!c.isSel && !c.isHov && placed.some(r => r.x1 < rect.x2 && r.x2 > rect.x1 && r.y1 < rect.y2 && r.y2 > rect.y1)) continue
        placed.push(rect)

        ctx.textAlign = 'center'; ctx.textBaseline = 'top'
        ctx.lineJoin = 'round'
        ctx.lineWidth = 3 / z
        ctx.strokeStyle = isDark ? 'rgba(2,6,23,0.85)' : 'rgba(248,250,252,0.9)'
        ctx.strokeText(c.entity.name, c.pos.x, c.pos.y + c.rr + 5 / z)
        ctx.fillStyle = isDark ? 'rgba(226,232,240,0.95)' : 'rgba(51,65,85,0.95)'
        ctx.fillText(c.entity.name, c.pos.x, c.pos.y + c.rr + 5 / z)
      }

      ctx.restore()
      // 记录位图这次绘制用的视图：后续变换补间以它为基准换算
      bufferViewRef.current = { pan: { x: p.x, y: p.y }, zoom: z }
      animationRef.current = requestAnimationFrame(draw)
    }

    // 唤醒：只标记脏；心跳由 draw 链自己维持
    const kick = () => { dirty = true }
    kickRef.current = kick

    // 主题切换会改绘制配色（draw 内读 dark 类），随类名变更标记脏补一帧
    const themeObserver = new MutationObserver(kick)
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    animationRef.current = requestAnimationFrame(draw)
    return () => {
      kickRef.current = null
      themeObserver.disconnect()
      cancelAnimationFrame(animationRef.current)
    }
  }, [canvasRef, entities])

  // --- Resize observer ---
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return
    const resize = () => {
      const dpr = window.devicePixelRatio || 1
      const rect = canvas.getBoundingClientRect()
      if (rect.width > 0 && rect.height > 0) {
        canvas.width = Math.round(rect.width * dpr); canvas.height = Math.round(rect.height * dpr)
        const ctx = canvas.getContext('2d'); if (ctx) ctx.scale(dpr, dpr)
      }
      kickRef.current?.()
    }
    resize()
    const obs = new ResizeObserver(resize); obs.observe(canvas)
    return () => obs.disconnect()
  }, [canvasRef, entities.length])

  // --- Mouse interaction (hit-test, pan, zoom, drag node, hover highlight) ---
  useEffect(() => {
    const canvas = canvasRef.current; if (!canvas) return
    const drag = options.dragRef
    let mode: 'none' | 'pan' | 'node' = 'none'
    let moved = false
    let startCX = 0, startCY = 0
    let startPanX = 0, startPanY = 0
    let dragId: string | null = null
    let dragOX = 0, dragOY = 0

    const toGraph = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      const z = dispZoomRef.current, p = dispPanRef.current
      return { x: (clientX - rect.left - p.x) / z, y: (clientY - rect.top - p.y) / z }
    }

    const hitTest = (sx: number, sy: number): { entity?: string; relation?: string } => {
      const z = dispZoomRef.current, p = dispPanRef.current
      const rect = canvas.getBoundingClientRect()
      const x = (sx - rect.left - p.x) / z, y = (sy - rect.top - p.y) / z

      for (const entity of entities) {
        const pos = posMapRef.current.get(entity.id); if (!pos) continue
        const r = nodeRadius(entity) + 3 / z
        if ((x - pos.x) ** 2 + (y - pos.y) ** 2 <= r * r) return { entity: entity.id }
      }
      for (const rel of relationsRef.current) {
        const src = posMapRef.current.get(rel.sourceEntityId), tgt = posMapRef.current.get(rel.targetEntityId)
        if (!src || !tgt) continue
        const sEnt = entityMapRef.current.get(rel.sourceEntityId), tEnt = entityMapRef.current.get(rel.targetEntityId)
        const sR = sEnt ? nodeRadius(sEnt) : 5
        const tR = tEnt ? nodeRadius(tEnt) : 5
        const dx = tgt.x - src.x, dy = tgt.y - src.y, dist = Math.sqrt(dx * dx + dy * dy); if (dist < 1) continue
        const ux = dx / dist, uy = dy / dist
        const x1 = src.x + ux * sR, y1 = src.y + uy * sR, x2 = tgt.x - ux * (tR + 2), y2 = tgt.y - uy * (tR + 2)
        const len2 = (x2 - x1) ** 2 + (y2 - y1) ** 2; if (len2 < 1) continue
        const t = Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / len2))
        const px = x1 + t * (x2 - x1), py = y1 + t * (y2 - y1)
        if (Math.sqrt((x - px) ** 2 + (y - py) ** 2) < 8 / z) return { relation: rel.id }
      }
      return {}
    }

    const onMove = (e: MouseEvent) => {
      if (mode !== 'none') { canvas.style.cursor = 'grabbing'; return }
      const hit = hitTest(e.clientX, e.clientY)
      const nextHover = hit.entity ?? null
      if (hoveredIdRef.current !== nextHover) {
        hoveredIdRef.current = nextHover
        kickRef.current?.()
      }
      canvas.style.cursor = (hit.entity || hit.relation) ? 'pointer' : 'grab'
    }

    const onLeave = () => {
      if (hoveredIdRef.current !== null) {
        hoveredIdRef.current = null
        kickRef.current?.()
      }
    }

    const onWinMove = (e: MouseEvent) => {
      if (mode === 'none') return
      if (Math.abs(e.clientX - startCX) > 3 || Math.abs(e.clientY - startCY) > 3) moved = true
      if (mode === 'pan') {
        // 直接写 panRef + 唤醒绘制：拖动期间逐帧 setState 会整页重渲染，掉帧；
        // React 状态只在松手时提交一次
        panRef.current = { x: startPanX + e.clientX - startCX, y: startPanY + e.clientY - startCY }
        kickRef.current?.()
      } else if (mode === 'node' && dragId) {
        const g = toGraph(e.clientX, e.clientY)
        const x = g.x - dragOX, y = g.y - dragOY
        const pos = posMapRef.current.get(dragId)
        if (pos) { pos.x = x; pos.y = y }
        drag.current = { id: dragId, x, y }
        callbacksRef.current.setNodePosition(dragId, x, y)
        kickRef.current?.()
      }
    }

    const onWinUp = () => {
      if (mode === 'node' && dragId) {
        drag.current = { id: null, x: 0, y: 0 }
        callbacksRef.current.onWakeSimulation()
      } else if (mode === 'pan') {
        // 松手时把最终平移提交回 React 状态（拖动期间只写 panRef）
        callbacksRef.current.onPanChange({ x: panRef.current.x, y: panRef.current.y })
      }
      mode = 'none'; dragId = null
    }

    const onDown = (e: MouseEvent) => {
      if (e.button !== 0) return
      cancelTween()
      moved = false
      startCX = e.clientX; startCY = e.clientY
      const hit = hitTest(e.clientX, e.clientY)
      if (hit.entity) {
        mode = 'node'; dragId = hit.entity
        const pos = posMapRef.current.get(hit.entity)
        const g = toGraph(e.clientX, e.clientY)
        dragOX = pos ? g.x - pos.x : 0
        dragOY = pos ? g.y - pos.y : 0
        if (pos) drag.current = { id: hit.entity, x: pos.x, y: pos.y }
      } else {
        mode = 'pan'
        startPanX = panRef.current.x; startPanY = panRef.current.y
      }
    }

    const onClick = (e: MouseEvent) => {
      if (moved) { moved = false; return }
      const hit = hitTest(e.clientX, e.clientY)
      if (hit.entity) callbacksRef.current.onSelectEntity(hit.entity)
      else if (hit.relation) callbacksRef.current.onDeleteRelation(hit.relation)
      else callbacksRef.current.onDeselect()
    }

    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      cancelTween()
      const rect = canvas.getBoundingClientRect()
      const mx = e.clientX - rect.left, my = e.clientY - rect.top
      const cz = zoomRef.current, cp = panRef.current
      const nz = Math.max(0.3, Math.min(3, cz * (e.deltaY > 0 ? 0.9 : 1.1)))
      const s = nz / cz
      callbacksRef.current.onZoomChange(nz)
      callbacksRef.current.onPanChange({ x: mx - (mx - cp.x) * s, y: my - (my - cp.y) * s })
    }

    canvas.addEventListener('mousedown', onDown)
    canvas.addEventListener('mousemove', onMove)
    canvas.addEventListener('mouseleave', onLeave)
    canvas.addEventListener('click', onClick)
    canvas.addEventListener('wheel', onWheel, { passive: false })
    window.addEventListener('mousemove', onWinMove)
    window.addEventListener('mouseup', onWinUp)
    return () => {
      canvas.removeEventListener('mousedown', onDown); canvas.removeEventListener('mousemove', onMove)
      canvas.removeEventListener('mouseleave', onLeave)
      canvas.removeEventListener('click', onClick); canvas.removeEventListener('wheel', onWheel)
      window.removeEventListener('mousemove', onWinMove)
      window.removeEventListener('mouseup', onWinUp)
    }
  }, [canvasRef, entities, options.dragRef, cancelTween])

  // 平滑地将视图居中到指定实体（从侧栏/详情跳转时用）
  const centerOnEntity = useCallback((id: string) => {
    const pos = posMapRef.current.get(id)
    const canvas = canvasRef.current
    if (!pos || !canvas) return
    const rect = canvas.getBoundingClientRect()
    const z = Math.max(0.3, Math.min(1.5, dispZoomRef.current))
    const toPan = { x: rect.width / 2 - pos.x * z, y: rect.height / 2 - pos.y * z }
    startViewTween(toPan, z, 450)
    // 同步逻辑态，避免动画结束后显示值向旧逻辑值漂移
    callbacksRef.current.onPanChange(toPan)
    callbacksRef.current.onZoomChange(z)
  }, [canvasRef, startViewTween])

  // 平滑地将整幅图谱适配进视口（首次布局收敛后用）
  const fitToNodes = useCallback((nodes: NodePosition[]) => {
    const canvas = canvasRef.current
    if (!canvas || nodes.length === 0) return
    const rect = canvas.getBoundingClientRect()
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
    for (const n of nodes) {
      minX = Math.min(minX, n.x); maxX = Math.max(maxX, n.x)
      minY = Math.min(minY, n.y); maxY = Math.max(maxY, n.y)
    }
    const bw = Math.max(maxX - minX, 1), bh = Math.max(maxY - minY, 1)
    const pad = 70
    const z = Math.max(0.3, Math.min(1.5, Math.min((rect.width - pad * 2) / bw, (rect.height - pad * 2) / bh)))
    const toPan = { x: rect.width / 2 - ((minX + maxX) / 2) * z, y: rect.height / 2 - ((minY + maxY) / 2) * z }
    startViewTween(toPan, z, 600)
    callbacksRef.current.onPanChange(toPan)
    callbacksRef.current.onZoomChange(z)
  }, [canvasRef, startViewTween])

  return { centerOnEntity, fitToNodes }
}

export default function GraphPage() {
  const { t } = useTranslation('knowledge')
  const navigate = useNavigate()
  const [selectedEntityId, setSelectedEntityId] = useState<string | null>(null)
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [entitySearch, setEntitySearch] = useState('')
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [showExtractDialog, setShowExtractDialog] = useState(false)
  const [extractSearch, setExtractSearch] = useState('')
  const [selectedNoteIds, setSelectedNoteIds] = useState<Set<string>>(new Set())
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set())
  const [extractResults, setExtractResults] = useState<Map<string, IExtractGraphResult | { error: string }>>(new Map())
  const [isExtracting, setIsExtracting] = useState(false)
  const [extractQueued, setExtractQueued] = useState<string | null>(null)
  const [layoutKey, setLayoutKey] = useState(0)
  const [previewNoteId, setPreviewNoteId] = useState<string | null>(null)
  const [previewNoteTitle, setPreviewNoteTitle] = useState('')
  const [previewNoteContent, setPreviewNoteContent] = useState('')
  const [isLoadingNote, setIsLoadingNote] = useState(false)
  const [refreshKey, setRefreshKey] = useState(0)

  const [entities, setEntities] = useState<IGraphEntity[]>([])
  const [relations, setRelations] = useState<IGraphRelation[]>([])
  const [isStreaming, setIsStreaming] = useState(true)
  const [streamMeta, setStreamMeta] = useState<{ entityCount: number; relationCount: number } | null>(null)
  const [loadedRelations, setLoadedRelations] = useState(0)

  const refreshGraph = useCallback(() => {
    setEntities([]); setRelations([]); setIsStreaming(true)
    setStreamMeta(null); setLoadedRelations(0); setRefreshKey(k => k + 1)
  }, [])

  useEffect(() => {
    const ac = new AbortController()
    const run = async () => {
      try {
        await graphService.streamGraph({
          onMeta: (m) => { setStreamMeta(m); setLoadedRelations(0) },
          onEntities: (e) => setEntities(e),
          onRelations: (b) => { setRelations(p => [...p, ...b]); setLoadedRelations(p => p + b.length) },
          onDone: () => setIsStreaming(false),
          onError: () => {
            graphService.getGraph().then(d => { if (!ac.signal.aborted) { setEntities(d.entities); setRelations(d.relations); setIsStreaming(false) } }).catch(() => setIsStreaming(false))
          },
        }, ac.signal)
      } catch {
        graphService.getGraph().then(d => { if (!ac.signal.aborted) { setEntities(d.entities); setRelations(d.relations); setIsStreaming(false) } }).catch(() => setIsStreaming(false))
      }
    }
    run()
    return () => ac.abort()
  }, [refreshKey])

  const isLoading = isStreaming && entities.length === 0

  const { data: entityDetail } = useQuery({
    queryKey: ['graph-entity', selectedEntityId],
    queryFn: () => graphService.getEntity(selectedEntityId!),
    enabled: !!selectedEntityId,
  })

  const deleteEntityMutation = useMutation({
    mutationFn: (id: string) => graphService.deleteEntity(id),
    onSuccess: () => { refreshGraph(); setSelectedEntityId(null) },
  })

  const deleteRelationMutation = useMutation({
    mutationFn: (id: string) => graphService.deleteRelation(id),
    onSuccess: () => refreshGraph(),
  })

  const { data: notesData } = useQuery({
    queryKey: ['graph-extract-notes'],
    queryFn: () => noteService.getList({ page: 1, pageSize: 500 }),
    enabled: showExtractDialog,
  })

  const notes = useMemo(() => notesData?.items ?? [], [notesData])

  // 按父级笔记分组：父笔记标题来自笔记列表自身，无需额外查询
  const noteTitleMap = useMemo(() => {
    const map = new Map<string, string>()
    for (const n of notes) map.set(n.id, n.title)
    return map
  }, [notes])

  const groupedNotes = useMemo(() => {
    const kw = extractSearch.trim().toLowerCase()
    const filtered = notes.filter(n => !n.isDeleted && (!kw || n.title.toLowerCase().includes(kw) || n.content.toLowerCase().includes(kw)))
    const groups = new Map<string, INote[]>()
    for (const note of filtered) { const key = note.parentId || '__none__'; if (!groups.has(key)) groups.set(key, []); groups.get(key)!.push(note) }
    return [...groups.entries()].sort(([a], [b]) => {
      if (a === '__none__') return 1; if (b === '__none__') return -1
      return (noteTitleMap.get(a) || '').localeCompare(noteTitleMap.get(b) || '')
    })
  }, [notes, extractSearch, noteTitleMap])

  const toggleNoteSelection = (noteId: string) => {
    setSelectedNoteIds(prev => { const next = new Set(prev); if (next.has(noteId)) next.delete(noteId); else next.add(noteId); return next })
  }

  const toggleGroupSelection = (noteIds: string[]) => {
    setSelectedNoteIds(prev => {
      const next = new Set(prev)
      if (noteIds.every(id => next.has(id))) noteIds.forEach(id => next.delete(id))
      else noteIds.forEach(id => next.add(id))
      return next
    })
  }

  const handleBatchExtract = async () => {
    const ids = [...selectedNoteIds]; if (ids.length === 0) return
    setIsExtracting(true); setExtractResults(new Map())
    try {
      const result = await graphService.batchExtractQueue(ids)
      setExtractQueued(result.queuedCount > 0
        ? `${t('graph.queued', { n: result.queuedCount })}${result.skippedCount > 0 ? t('graph.queuedSkipped', { n: result.skippedCount }) : ''}`
        : t('graph.allRunning'))
      setTimeout(() => setExtractQueued(null), 5000)
    } catch (err) {
      setExtractResults(new Map([[ids[0], { error: (err as Error).message || t('graph.queueFailed') }]]))
    }
    setIsExtracting(false)
  }

  const filteredEntities = useMemo(() => {
    const kw = entitySearch.trim().toLowerCase()
    return entities.filter(e => (typeFilter === 'all' || e.type === typeFilter) && (!kw || `${e.name} ${e.description ?? ''}`.toLowerCase().includes(kw)))
  }, [entitySearch, entities, typeFilter])

  const filteredRelations = useMemo(() => {
    const ids = new Set(filteredEntities.map(e => e.id))
    return relations.filter(r => ids.has(r.sourceEntityId) && ids.has(r.targetEntityId))
  }, [filteredEntities, relations])

  // 容器尺寸变化时重新计算布局尺寸
  const [layoutSize, setLayoutSize] = useState({ w: 1200, h: 800 })

  useEffect(() => {
    const container = containerRef.current
    if (!container) return
    const measure = () => setLayoutSize({ w: container.clientWidth || 1200, h: container.clientHeight || 800 })
    measure()
    const obs = new ResizeObserver(measure)
    obs.observe(container)
    return () => obs.disconnect()
  }, [])

  const dragRef = useRef<DragState>({ id: null, x: 0, y: 0 })
  const [wakeKey, setWakeKey] = useState(0)
  const [externalHoverId, setExternalHoverId] = useState<string | null>(null)
  const firstSettleRef = useRef(true)
  const fitToNodesRef = useRef<(nodes: NodePosition[]) => void>(() => {})

  const { positions, setNodePosition } = useForceLayout(filteredEntities, filteredRelations, layoutSize.w, layoutSize.h, layoutKey, dragRef, wakeKey, (nodes) => {
    // 首次布局收敛后自动适配视图，把整个图谱框进画面
    if (!firstSettleRef.current) return
    firstSettleRef.current = false
    fitToNodesRef.current(nodes)
  })

  const { centerOnEntity, fitToNodes } = useCanvasRenderer(canvasRef, filteredEntities, filteredRelations, positions, {
    zoom, pan, selectedEntityId, externalHoverId,
    onSelectEntity: setSelectedEntityId,
    onDeleteRelation: (id) => deleteRelationMutation.mutate(id),
    onDeselect: () => setSelectedEntityId(null),
    onPanChange: setPan,
    onZoomChange: setZoom,
    onWakeSimulation: () => setWakeKey(k => k + 1),
    setNodePosition,
    dragRef,
  })
  useEffect(() => { fitToNodesRef.current = fitToNodes }, [fitToNodes])

  const entityTypes = useMemo(() => [...new Set(entities.map(e => e.type))], [entities])

  const typeCounts = useMemo(() => {
    const m = new Map<string, number>()
    for (const e of entities) m.set(e.type, (m.get(e.type) ?? 0) + 1)
    return m
  }, [entities])

  const handleResetView = () => { setZoom(1); setPan({ x: 0, y: 0 }) }
  const handleAutoLayout = () => { firstSettleRef.current = true; setLayoutKey(prev => prev + 1) }

  const handleOpenNotePreview = useCallback(async (noteId: string, noteTitle: string) => {
    setPreviewNoteId(noteId)
    setPreviewNoteTitle(noteTitle)
    setIsLoadingNote(true)
    setPreviewNoteContent('')
    try {
      const note = await noteService.getById(noteId)
      setPreviewNoteContent(note.content || t('graph.noContent'))
    } catch {
      setPreviewNoteContent(t('common:loadingFailed'))
    } finally {
      setIsLoadingNote(false)
    }
  }, [t])

  const mainContent = (
    <div className="flex flex-1 flex-col bg-transparent">
      {/* 工具条与画布同处一块面，只留底部分隔线；外框四角由根的圆角裁切，这里不再自成卡片 */}
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-gray-200/80 bg-[var(--region-content-solid,var(--region-content))] px-4 dark:border-white/[0.07] ">
        <div className="flex items-center gap-1.5"><div className="mr-1 flex items-center gap-2 border-r border-gray-200 pr-3 dark:border-white/[0.08]"><Network size={16} className="text-blue-500" /><span className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t('graph.title')}</span></div>
          <Button variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200" onClick={() => setZoom(z => Math.min(z + 0.2, 3))}  title={t('graph.zoomIn')}><ZoomIn size={15} /></Button>
          <Button variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200" onClick={() => setZoom(z => Math.max(z - 0.2, 0.3))}  title={t('graph.zoomOut')}><ZoomOut size={15} /></Button>
          <Button variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200" onClick={handleResetView}  title={t('graph.resetView')}><RotateCcw size={15} /></Button>
          <div className="mx-1 h-5 w-px bg-gray-200 dark:bg-gray-700" />
          <Button variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-700 dark:text-gray-400 dark:hover:bg-gray-800 dark:hover:text-gray-200" onClick={handleAutoLayout}  title={t('graph.autoLayout')}><Network size={15} /></Button>
          <span className="ml-1 text-xs text-gray-400">{Math.round(zoom * 100)}%</span>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="primary" tone="emerald" size="sm" className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-emerald-500" onClick={() => setShowExtractDialog(true)}  title={t('graph.extractTooltip')}>
            <Sparkles size={13} />{t('graph.extractFromNotes')}
          </Button>
        </div>
      </div>
      <div ref={containerRef} className="relative flex-1 overflow-hidden">
          <canvas ref={canvasRef} className="block h-full w-full" style={{ cursor: 'grab', width: '100%', height: '100%' }} />

          {isLoading && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-[var(--region-card-soft)] text-gray-500 ">
              <Loader2 size={32} className="animate-spin text-indigo-500" />
              {streamMeta ? (
                <div className="mt-3 text-center">
                  <p className="text-sm">{t('graph.loading')}</p>
                  <p className="mt-1 text-xs text-gray-400">{t('graph.loadingProgress', { entities: streamMeta.entityCount, loaded: loadedRelations, total: streamMeta.relationCount })}</p>
                  <div className="mx-auto mt-2 h-1 w-48 overflow-hidden rounded-full bg-gray-200 dark:bg-gray-700">
                    <div className="h-full rounded-full bg-indigo-500 transition-all duration-300" style={{ width: streamMeta.relationCount > 0 ? `${Math.min(100, Math.round((loadedRelations / streamMeta.relationCount) * 100))}%` : '100%' }} />
                  </div>
                </div>
              ) : <p className="mt-3 text-sm">{t('graph.connecting')}</p>}
            </div>
          )}

          {!isLoading && !entities.length && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-4 bg-gray-50 dark:bg-gray-950">
              <div className="flex h-20 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-900/30 dark:to-purple-900/30"><Network size={36} className="text-indigo-500" /></div>
              <div className="text-center"><h3 className="text-base font-medium text-gray-800 dark:text-gray-100">{t('graph.emptyTitle')}</h3><p className="mt-1 text-sm text-gray-500">{t('graph.emptyHint')}</p></div>
              <Button variant="primary" tone="emerald" className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-600" onClick={() => setShowExtractDialog(true)}><Sparkles size={15} />{t('graph.extractFromNotes')}</Button>
            </div>
          )}

          {/* 图例不加 backdrop-blur：布局动画期间画布每帧重绘，blur 面会跟着每帧重新栅格化（弱 GPU 上掉帧） */}
          <div className="absolute bottom-4 left-4 z-10 rounded-xl border border-gray-200/80 bg-white/90 px-3 py-2 shadow-md dark:border-white/10 dark:bg-gray-900/90">
            <div className="flex flex-wrap gap-3">
              {Object.entries(ENTITY_COLORS).slice(0, 5).map(([type, color]) => (
                <span key={type} className="flex items-center gap-1.5 text-[10px] text-gray-600 dark:text-gray-400">
                  <span className="h-2.5 w-2.5 rounded-full shadow-sm" style={{ backgroundColor: color }} />{entityTypeLabel(type)}
                </span>
              ))}
            </div>
          </div>
        </div>

      {showExtractDialog && (
        <Modal open onClose={() => { setShowExtractDialog(false); setSelectedNoteIds(new Set()); setExtractResults(new Map()); setExtractSearch('') }} size="lg" className="flex max-h-[85vh] flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-emerald-100 dark:bg-emerald-900/30"><Sparkles size={16} className="text-emerald-600 dark:text-emerald-400" /></div>
                <div><h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t('graph.extractDialogTitle')}</h3><p className="text-xs text-gray-500">{selectedNoteIds.size > 0 ? t('graph.selectedNotes', { n: selectedNoteIds.size }) : t('graph.extractDialogHint')}</p></div>
              </div>
              <SurfaceButton onClick={() => { setShowExtractDialog(false); setSelectedNoteIds(new Set()); setExtractResults(new Map()); setExtractSearch('') }} className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-200"><X size={18} /></SurfaceButton>
            </div>
            <div className="shrink-0 border-b border-gray-100 px-5 py-3 dark:border-gray-700">
              <SearchInput tone="emerald"
                value={extractSearch}
                onChange={(e) => setExtractSearch(e.target.value)}
                placeholder={t('graph.searchNotesPlaceholder')}
                className="w-full"
              />
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-2">
              {groupedNotes.length === 0 ? (<div className="px-4 py-8 text-center text-sm text-gray-500">{extractSearch ? t('graph.noMatchingNotes') : t('graph.noNotes')}</div>) : (
                groupedNotes.map(([groupId, groupNotes]) => {
                  const isExpanded = expandedGroups.has(groupId)
                  const groupName = groupId === '__none__' ? t('graph.ungrouped') : (noteTitleMap.get(groupId) || t('graph.untitledNote'))
                  const allSelected = groupNotes.every(n => selectedNoteIds.has(n.id))
                  const someSelected = groupNotes.some(n => selectedNoteIds.has(n.id))
                  return (
                    <div key={groupId} className="mb-1">
                      <TreeRow
                        expandable
                        expanded={isExpanded}
                        onToggle={() => { setExpandedGroups(prev => { const next = new Set(prev); if (next.has(groupId)) next.delete(groupId); else next.add(groupId); return next }) }}
                        tone="emerald"
                        icon={<FileText size={14} className="shrink-0 text-emerald-500" />}
                        label={groupName}
                        labelClassName="text-xs font-medium text-gray-600 dark:text-gray-300"
                        onClick={() => { setExpandedGroups(prev => { const next = new Set(prev); if (next.has(groupId)) next.delete(groupId); else next.add(groupId); return next }) }}
                        badge={<span className="text-[10px] text-gray-400">{groupNotes.length}</span>}
                        actions={(
                          <div onClick={(e) => { e.stopPropagation(); toggleGroupSelection(groupNotes.map(n => n.id)) }} className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded border transition-colors ${allSelected ? 'border-emerald-500 bg-emerald-500' : someSelected ? 'border-emerald-400 bg-emerald-100 dark:bg-emerald-900/30' : 'border-gray-300 dark:border-gray-600'}`}>{(allSelected || someSelected) && <Check size={10} className="text-white" />}</div>
                        )}
                      />
                      {isExpanded && (<div className="ml-5 space-y-0.5">{groupNotes.map((note) => { const isSelected = selectedNoteIds.has(note.id); const result = extractResults.get(note.id); return (
                        <div key={note.id} onClick={() => toggleNoteSelection(note.id)} className={`flex cursor-pointer items-start gap-2.5 rounded-lg px-3 py-2.5 transition-colors ${isSelected ? 'bg-emerald-50 dark:bg-emerald-900/20' : 'hover:bg-gray-50 dark:hover:bg-gray-700/50'}`}>                          <div className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${isSelected ? 'border-emerald-500 bg-emerald-500' : 'border-gray-300 dark:border-gray-600'}`}>{isSelected && <Check size={10} className="text-white" />}</div>
                          <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><span className="truncate text-sm font-medium text-gray-800 dark:text-gray-100">{note.title || t('graph.untitledNote')}</span>{result && 'newEntities' in result && <span className="flex items-center gap-1 text-[10px] text-emerald-600">{t('graph.resultDelta', { entities: result.newEntities, relations: result.newRelations })}</span>}{result && 'error' in result && <span className="text-[10px] text-red-500">{t('graph.failed')}</span>}</div><p className="mt-0.5 line-clamp-1 text-xs text-gray-400 dark:text-gray-500">{note.content?.slice(0, 80) || t('graph.noContent')}</p></div>
                        </div>) })}</div>)}
                    </div>)
                })
              )}
            </div>
            <div className="shrink-0 border-t border-gray-100 px-5 py-4 dark:border-gray-700">
              <div className="flex items-center justify-between">
                <Button variant="link" tone="gray" size="sm" className="text-xs text-gray-500 transition-colors hover:text-gray-700 dark:hover:text-gray-300" onClick={() => { const allNoteIds = groupedNotes.flatMap(([, ns]) => ns.map(n => n.id)); toggleGroupSelection(allNoteIds) }}>{selectedNoteIds.size > 0 ? t('graph.deselectAll') : t('common:selectAll')}</Button>
                <Button variant="primary" tone="emerald" className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50" onClick={handleBatchExtract} disabled={selectedNoteIds.size === 0 || isExtracting}>
                  {isExtracting ? (<><Loader2 size={14} className="animate-spin" />{t('graph.extracting')}</>) : (<><Sparkles size={14} />{t('graph.extractSelected', { n: selectedNoteIds.size })}</>)}
                </Button>
                {extractQueued && (
                  <span className="flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                    <Check size={12} />{extractQueued}
                  </span>
                )}
              </div>
            </div>
        </Modal>
      )}

      {previewNoteId && (
        <Modal open onClose={() => { setPreviewNoteId(null); setPreviewNoteContent('') }} size="2xl" className="flex max-h-[85vh] max-w-4xl flex-col overflow-hidden">
          <div className="flex shrink-0 items-center justify-between border-b border-gray-100 px-5 py-4 dark:border-gray-700">
              <div className="flex items-center gap-2.5">
                <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-100 dark:bg-indigo-900/30">
                  <FolderOpen size={16} className="text-indigo-600 dark:text-indigo-400" />
                </div>
                <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{previewNoteTitle}</h3>
              </div>
              <SurfaceButton onClick={() => { setPreviewNoteId(null); setPreviewNoteContent('') }} className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-700 dark:hover:text-gray-200"><X size={18} /></SurfaceButton>
            </div>
            <div className="flex-1 overflow-y-auto p-6">
              {isLoadingNote ? (
                <div className="flex items-center justify-center gap-2 py-12 text-gray-400"><Loader2 size={20} className="animate-spin" />{t('common:loading')}</div>
              ) : (
                <Suspense fallback={null}>
                  <ThemedMarkdown source={previewNoteContent} />
                </Suspense>
              )}
            </div>
        </Modal>
      )}
    </div>
  )

  const rightPanel = selectedEntityId && entityDetail ? (
    <div className="flex w-80 shrink-0 flex-col border-l border-gray-200/80 dark:border-white/[0.06]">
      <div className="flex items-center justify-between border-b border-gray-100 px-4 py-3 dark:border-gray-800">
        <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-100">{t('graph.entityDetails')}</h2>
        <div className="flex items-center gap-1">
          <IconButton variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-red-50 hover:text-red-500 dark:hover:bg-red-900/20" label={t('graph.deleteEntity')} onClick={() => deleteEntityMutation.mutate(selectedEntityId)}  title={t('graph.deleteEntity')}><Trash2 size={14} /></IconButton>
          <IconButton variant="ghost" tone="gray" className="rounded-lg p-1.5 text-gray-400 transition-colors hover:bg-gray-100 hover:text-gray-600 dark:hover:bg-gray-800 dark:hover:text-gray-200" label={t('common:close')} onClick={() => setSelectedEntityId(null)}  title={t('common:close')}><X size={14} /></IconButton>
        </div>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mb-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg shadow-sm" style={{ backgroundColor: `${ENTITY_COLORS[entityDetail.type] || ENTITY_COLORS.custom}15` }}>
              {(() => { const Icon = ENTITY_ICONS[entityDetail.type] || ENTITY_ICONS.custom; return <Icon size={18} style={{ color: ENTITY_COLORS[entityDetail.type] || ENTITY_COLORS.custom }} /> })()}
            </div>
            <div>
              <h3 className="text-base font-semibold text-gray-800 dark:text-gray-100">{entityDetail.name}</h3>
              <span className="inline-block rounded-full px-2 py-0.5 text-[10px] font-medium" style={{ backgroundColor: `${ENTITY_COLORS[entityDetail.type] || ENTITY_COLORS.custom}15`, color: ENTITY_COLORS[entityDetail.type] || ENTITY_COLORS.custom }}>{entityTypeLabel(entityDetail.type)}</span>
            </div>
          </div>
          {entityDetail.description && <p className="mt-3 text-sm leading-relaxed text-gray-600 dark:text-gray-400">{entityDetail.description}</p>}
        </div>
        {entityDetail.sourceNotes.length > 0 && (
          <div className="mb-4">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-gray-400">{t('graph.sourceNotes', { n: entityDetail.sourceNotes.length })}</h4>
            <div className="space-y-1">{entityDetail.sourceNotes.map(n => (
              <div key={n.noteId} onClick={() => handleOpenNotePreview(n.noteId, n.title)} className="cursor-pointer truncate rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 transition-colors hover:bg-indigo-50 hover:text-indigo-600 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-indigo-900/20 dark:hover:text-indigo-400">
                • {n.title}
              </div>
            ))}</div>
          </div>
        )}
        {entityDetail.sourceWikiDocuments?.length > 0 && (
          <div className="mb-4">
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-gray-400">{t('graph.sourceWiki', { n: entityDetail.sourceWikiDocuments.length })}</h4>
            <div className="space-y-1">{entityDetail.sourceWikiDocuments.map(w => (
              <div key={w.wikiDocumentId} onClick={() => navigate(`/wiki?doc=${w.wikiDocumentId}`)} className="flex cursor-pointer items-center gap-1.5 truncate rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600 transition-colors hover:bg-emerald-50 hover:text-emerald-600 dark:bg-gray-800 dark:text-gray-400 dark:hover:bg-emerald-900/20 dark:hover:text-emerald-400">
                <BookText size={12} className="shrink-0" />
                <span className="truncate">{w.projectName ? `${w.projectName} · ` : ''}{w.title}</span>
              </div>
            ))}</div>
          </div>
        )}
        {entityDetail.relations.length > 0 && (
          <div>
            <h4 className="mb-2 text-xs font-medium uppercase tracking-wider text-gray-400">{t('graph.relationsTitle', { n: entityDetail.relations.length })}</h4>
            <div className="space-y-1">{entityDetail.relations.map(rel => {
              const otherId = rel.sourceEntityId === entityDetail.id ? rel.targetEntityId : rel.sourceEntityId
              return (
                <div
                  key={rel.id}
                  onClick={() => { setSelectedEntityId(otherId); centerOnEntity(otherId) }}
                  onMouseEnter={() => setExternalHoverId(otherId)}
                  onMouseLeave={() => setExternalHoverId(null)}
                  className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-gray-50 px-3 py-2 text-xs transition-colors hover:bg-indigo-50 dark:bg-gray-800 dark:hover:bg-indigo-950/30"
                >
                  <span className="truncate font-medium text-gray-700 dark:text-gray-300" title={rel.sourceEntityName}>{rel.sourceEntityName}</span>
                  <span className="shrink-0 text-gray-400">{relationLabel(rel.relationType)}</span>
                  <span className="shrink-0 text-indigo-400">→</span>
                  <span className="truncate font-medium text-gray-700 dark:text-gray-300" title={rel.targetEntityName}>{rel.targetEntityName}</span>
                </div>
              )
            })}</div>
          </div>
        )}
      </div>
    </div>
  ) : null

  return (
    <AppLayout showSidebar={false} mainContent={
      <PageContainer variant="fill" className="overflow-hidden">
        {mainContent}
        {rightPanel}
      </PageContainer>
    }>
      <div className="relative isolate sheet-underlay flex w-64 shrink-0 flex-col rounded-l-2xl bg-[var(--region-secondary-solid,var(--region-secondary))]">
        <div className="border-b border-gray-200/80 bg-[var(--region-content-solid,var(--region-content))] p-4 dark:border-white/[0.07] ">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-500 dark:text-gray-400">{t('graph.entitiesHeader')}</h2>
            <span className="text-[11px] tabular-nums text-gray-400">{filteredEntities.length} / {entities.length}</span>
          </div>
          <div className="relative mb-3">
            <SearchInput tone="blue"
              value={entitySearch}
              onChange={(e) => setEntitySearch(e.target.value)}
              placeholder={t('graph.searchEntitiesPlaceholder')}
              className="w-full"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            <SurfaceButton onClick={() => setTypeFilter('all')} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${typeFilter === 'all' ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/40 dark:text-indigo-200' : 'border-transparent text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/[0.06]'}`}>{t('common:all')} {entities.length}</SurfaceButton>
            {entityTypes.map(type => (
              <SurfaceButton key={type} onClick={() => setTypeFilter(type)} className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] transition-colors ${typeFilter === type ? 'border-indigo-500 bg-indigo-50 text-indigo-700 dark:border-indigo-400 dark:bg-indigo-950/40 dark:text-indigo-200' : 'border-transparent text-gray-500 hover:bg-gray-100 dark:text-gray-400 dark:hover:bg-white/[0.06]'}`}>
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: ENTITY_COLORS[type] || ENTITY_COLORS.custom }} />{entityTypeLabel(type)} {typeCounts.get(type) ?? 0}
              </SurfaceButton>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-2 text-xs text-gray-500 dark:border-gray-800 dark:text-gray-400">
          <span><span className="font-semibold text-gray-800 dark:text-gray-200">{entities.length}</span> {t('graph.entitiesSuffix')}</span>
          <span className="text-gray-300 dark:text-gray-600">·</span>
          <span><span className="font-semibold text-gray-800 dark:text-gray-200">{relations.length}</span> {t('graph.relationsSuffix')}</span>
        </div>
        <div className="flex-1 overflow-y-auto p-1.5">
          {filteredEntities.length === 0 && <div className="py-8 text-center text-xs text-gray-400">{t('graph.noMatchingEntities')}</div>}
          {filteredEntities.map(entity => {
            const color = ENTITY_COLORS[entity.type] || ENTITY_COLORS.custom
            const active = selectedEntityId === entity.id
            return (
              <div
                key={entity.id}
                title={entity.name}
                onClick={() => { setSelectedEntityId(entity.id); centerOnEntity(entity.id) }}
                onMouseEnter={() => setExternalHoverId(entity.id)}
                onMouseLeave={() => setExternalHoverId(null)}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg px-2.5 py-2 transition-colors ${active ? 'bg-indigo-50 shadow-[inset_2px_0_0_#6366f1] dark:bg-indigo-500/10' : 'hover:bg-gray-50 dark:hover:bg-white/[0.04]'}`}
              >
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} />
                <span className={`flex-1 truncate text-sm ${active ? 'font-medium text-indigo-700 dark:text-indigo-200' : 'text-gray-700 dark:text-gray-200'}`}>{entity.name}</span>
                <span className="shrink-0 text-[10px] tabular-nums text-gray-400">{entity.relationCount}</span>
              </div>
            )
          })}
        </div>
      </div>
    </AppLayout>
  )
}
