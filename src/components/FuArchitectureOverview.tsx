import { useMemo, useState } from 'react'
import { ReactFlow, Background, MarkerType, Position, type Edge, type Node, type ReactFlowInstance, type Viewport } from '@xyflow/react'
import type { ArchitectureDrillNode, PhysicalFunctionalBlock } from '../types'

type FuKind = 'mem' | 'sxm' | 'vxm'
type Tone = 'control' | 'data' | 'storage' | 'compute' | 'boundary' | 'caution'

interface Card {
  id: string
  title: string
  subtitle: string
  detail: string
  source: string
  tone: Tone
  x: number
  y: number
  width?: number
  height?: number
  drillId?: string
  chips?: string[]
}
interface Link {
  from: string
  to: string
  label: string
  detail: string
  source: string
  tone: Tone
  dashed?: boolean
}
interface Props {
  kind: FuKind
  block: PhysicalFunctionalBlock
  nodes: Map<string, ArchitectureDrillNode>
  onNavigate: (id: string) => void
  onSelectNode: (id: string) => void
  onReady: (instance: ReactFlowInstance) => void
  onViewportChange: (viewport: Viewport) => void
}

function numberOf(node: ArchitectureDrillNode | undefined, name: string, fallback: number) {
  const value = node?.parameterRefs.find((item) => item.name === name)?.value
  return typeof value === 'number' ? value : fallback
}

function diagram(kind: FuKind, block: PhysicalFunctionalBlock, nodes: Map<string, ArchitectureDrillNode>): { cards: Card[]; links: Link[]; title: string; metrics: string[]; note: string } {
  if (kind === 'mem') {
    const base = `arch:${block.regionId}:mem`
    const execution = nodes.get(`${base}:execution`)
    const streams = nodes.get(`${base}:streams`)
    const groups = numberOf(execution, 'GROUPS', 13)
    const slices = numberOf(execution, 'SLICES', 52)
    const banks = numberOf(execution, 'BANKS', 104)
    const leaves = numberOf(execution, 'LEAVES', 416)
    const boundaries = numberOf(streams, 'MEM_BOUNDARIES', groups + 1)
    const groupChips = Array.from({ length: groups }, (_, index) => `G${index}`)
    const cards: Card[] = [
      { id: 'issue', title: 'Bank-local iMEM + Macro Frontends', subtitle: `${banks} sibling pairs / hemisphere`, detail: 'Each Bank owns peer u_imem_frontend and u_macro_frontend instances. FETCH passes one 96-bit word directly; the Scheduler issues a 64-bit MEM word.', source: 'rtl/icu/icu_mem/lpu_mem_subsystem.sv · gen_bank_frontend', tone: 'control', x: 40, y: 50, width: 430, drillId: `${base}:local-issue-path` },
      { id: 'adapter', title: 'MEM64 → Native32', subtitle: `${banks} command adapters / hemisphere`, detail: 'Only legal implemented MEM commands enter Native execution. The normal adapted command uses the short one-cycle control hop.', source: 'rtl/integration/lpu_mem_srf_command_integration.sv · gen_adapter', tone: 'control', x: 570, y: 50, width: 360, drillId: `${base}:native-adapter` },
      { id: 'east', title: 'EAST · Native MEM', subtitle: `${groups} Groups × ${Math.floor(slices / groups)} Slices × 2 Banks × 4 Leaves`, detail: `One hemisphere: ${slices} Slices, ${banks} Banks and ${leaves} independent 64-bit behavioral leaves. Each group contains four Slices; each Slice has two Bank control columns; each Bank has four leaves.`, source: 'rtl/mem_native/mem_hemisphere.sv · gen_group; rtl/mem_native/mem_slice.sv', tone: 'storage', x: 40, y: 300, width: 690, height: 290, drillId: block.regionId === 'east' ? `${base}:execution` : undefined, chips: groupChips },
      { id: 'west', title: 'WEST · Native MEM', subtitle: `${groups} Groups × ${Math.floor(slices / groups)} Slices × 2 Banks × 4 Leaves`, detail: `One hemisphere: ${slices} Slices, ${banks} Banks and ${leaves} independent 64-bit behavioral leaves. Group is a generated organization, not an independent relay module.`, source: 'rtl/mem_native/mem_hemisphere.sv · gen_group; rtl/mem_native/mem_group.sv', tone: 'storage', x: 770, y: 300, width: 690, height: 290, drillId: block.regionId === 'west' ? `${base}:execution` : undefined, chips: groupChips },
      { id: 'boundary', title: `MEM Boundary 0…${boundaries - 1}`, subtitle: 'East / West data directions · registered progression', detail: 'Boundary positions are internal state and routing, not separate Relay module instances. A Group consumes selected input; unconsumed Stream data advances; multiple producers targeting one cell raise conflict.', source: 'rtl/mem_native/mem_hemisphere.sv · boundary state and producer collision; rtl/integration/lpu_mem_srf_integration.sv', tone: 'data', x: 420, y: 670, width: 660, drillId: `${base}:streams`, chips: Array.from({ length: boundaries }, (_, index) => `B${index}`) },
      { id: 'legacy', title: 'Optional legacy Slice path', subtitle: 'USE_NATIVE_MEM=0 only', detail: 'The older lpu_mem_hemisphere/lpu_mem_column four Tile Slice organization is conditional. It is not the default top path. USE_SRAM_MACRO and FTLPU_USE_SRAM64X2048_MACRO further select optional storage implementation.', source: 'rtl/mem/lpu_mem_subsystem.sv · gen_legacy_execution; rtl/mem/lpu_mem_tile_slice.sv', tone: 'caution', x: 1110, y: 670, width: 350 },
    ]
    const links: Link[] = [
      { from: 'issue', to: 'adapter', label: 'MEM64', detail: 'Bank-local Scheduler drives the corresponding MEM64/Native32 command adapter.', source: 'rtl/mem/lpu_mem_subsystem.sv; rtl/integration/lpu_mem_srf_command_integration.sv', tone: 'control' },
      { from: 'adapter', to: 'east', label: 'Native32 issue', detail: 'The East hemisphere receives one private 32-bit Native command per Bank.', source: 'rtl/mem/lpu_mem_subsystem.sv · gen_native_execution', tone: 'control' },
      { from: 'adapter', to: 'west', label: 'Native32 issue', detail: 'The West hemisphere receives one private 32-bit Native command per Bank.', source: 'rtl/mem/lpu_mem_subsystem.sv · gen_native_execution', tone: 'control' },
      { from: 'east', to: 'boundary', label: 'Read / Write', detail: 'East Read produces to the right boundary; East Write observes the left boundary.', source: 'rtl/mem_native/mem_group.sv', tone: 'data' },
      { from: 'west', to: 'boundary', label: 'Read / Write', detail: 'West Read produces to the left boundary; West Write observes the right boundary.', source: 'rtl/mem_native/mem_group.sv', tone: 'data' },
    ]
    return { cards, links, title: 'MEM · Architecture Overview', metrics: [`2 hemispheres`, `${groups} groups / hemisphere`, `${banks} banks / hemisphere`, `${leaves} leaves / hemisphere`, `${boundaries} boundaries`], note: '当前默认 USE_NATIVE_MEM=1。SXM_MEM_BANK_MASK 可按全局 Bank Queue ID 选择专用 MEM 指令路径，默认全零、不保留物理 Bank；读写及对角线指令到达顶层 ready/valid 边界，对角线 SRAM 执行器未集成。' }
  }
  if (kind === 'sxm') {
    const base = `arch:${block.regionId}:sxm`
    const cards: Card[] = [
      { id: 'program', title: 'R6 Outer Local Program', subtitle: 'Target 5 T · Target 6 P', detail: 'The existing tail Relay sends 96-bit T/P words to one local frontend per Hemisphere.', source: 'rtl/core/lpu_fu_subsystem_cluster.sv · u_sxm_tp_frontend', tone: 'control', x: 70, y: 50, width: 350, drillId: `${base}:program-ingress` },
      { id: 't', title: 'T · iMEM + Macro Frontends', subtitle: '2048 × 96 bit default · peer instances', detail: 'Target 5 loads the T instruction stream. gen_tp[0] owns sibling u_imem_frontend and u_macro_frontend; FETCH is direct, then the Macro Scheduler issues by absolute cycle.', source: 'rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv · gen_tp[0]', tone: 'storage', x: 510, y: 50, width: 330, drillId: `${base}:t-frontend` },
      { id: 'p', title: 'P · iMEM + Macro Frontends', subtitle: '2048 × 96 bit default · peer instances', detail: 'Target 6 loads the independent P stream. gen_tp[1] owns the same sibling pair; T and P may issue in the same cycle.', source: 'rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv · gen_tp[1]', tone: 'storage', x: 510, y: 290, width: 330, drillId: `${base}:p-frontend` },
      { id: 'issue', title: 'T/P execution handoff', subtitle: 'ready / valid / operand / cycle', detail: 'Decoded T/P instructions reach top-level execution ports. A functional T/P executor and SRF injection are not integrated.', source: 'rtl/lpu_top.sv · sxm_tp_issue_*', tone: 'boundary', x: 930, y: 160, width: 400, drillId: `${base}:issue-boundary` },
      { id: 'stream', title: 'Registered Stream Boundary', subtitle: 'MEM ↔ SXM ↔ MXM · transport only', detail: 'The existing stream transport remains a registered hop; the new T/P issue outputs do not execute through it.', source: 'rtl/core/lpu_fu_subsystem_cluster.sv · u_sxm_transport', tone: 'data', x: 930, y: 470, width: 400, drillId: `${base}:stream-boundary` },
      { id: 'batch', title: 'Separate batch WriteTap', subtitle: 'Not the formal Program endpoint', detail: 'The older typed batch lpu_sxm_subsystem and its MEM Adapter/WriteTap completion remain a separate path. Raw416 is independent core compatibility.', source: 'rtl/sxm/lpu_sxm_subsystem.sv; rtl/sxm/sxm_triangle_full_core.sv', tone: 'boundary', x: 70, y: 560, width: 770, drillId: `${base}:batch-writetap` },
    ]
    const links: Link[] = [
      { from: 'program', to: 't', label: 'target 5', detail: 'R6 forwards 96-bit T words to queue 0.', source: 'rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv', tone: 'control' },
      { from: 'program', to: 'p', label: 'target 6', detail: 'R6 forwards 96-bit P words to queue 1.', source: 'rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv', tone: 'control' },
      { from: 't', to: 'issue', label: 'T issue', detail: 'Absolute-cycle ready/valid issue; no integrated executor.', source: 'rtl/core/lpu_fu_subsystem_cluster.sv', tone: 'control' },
      { from: 'p', to: 'issue', label: 'P issue', detail: 'Independent absolute-cycle issue; may coincide with T.', source: 'rtl/core/lpu_fu_subsystem_cluster.sv', tone: 'control' },
    ]
    return { cards, links, title: 'SXM · T/P Program Frontends', metrics: ['2 Hemispheres', '4 independent T/P iMEMs', '2048 × 96 bit / queue · default', 'T/P issue: 245 checks PASS'], note: 'The Program path reaches a top-level T/P issue handoff. T/P data execution, SRF injection and SXM QCTL remain unconnected. The old ROW/416-bit and batch WriteTap modules remain separate.' }
  }
  const base = 'arch:central:vxm'
  const tileNode = nodes.get(`${base}:tiles`)
  const tileCount = numberOf(tileNode, 'TILES', 4)
  const stages = numberOf(tileNode, 'STAGES', 16)
  const lanes = numberOf(tileNode, 'LANES', 8)
  const cards: Card[] = [
    { id: 'program', title: 'Program WRITE / PRIME', subtitle: 'Central direct · target 4', detail: 'Target 4 loads the eight VXM queue images directly. WRITE stores a 96-bit word; PRIME seals the image and starts prefetch. This path does not enter an East or West Relay chain.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · program_* / gen_queue', tone: 'control', x: 40, y: 30, width: 250, drillId: `${base}:program-boundary` },
    { id: 'imem', title: '8 queue-local iMEMs', subtitle: '256 × 96 bit / queue · default', detail: 'Each of the eight generated queue frontends owns a private 96-bit instruction memory. Depth 256 is the current top parameter default.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · gen_queue; rtl/icu/icu_vxm/lpu_vxm_local_imem_frontend.sv', tone: 'storage', x: 320, y: 30, width: 250, drillId: `${base}:local-imem` },
    { id: 'fifo', title: 'Queue-local FIFOs', subtitle: 'Word 4 · Context 4 · Config 3', detail: 'Prefetched words and absolute-cycle contexts are buffered in the frontend. A separate three-entry FU Configuration FIFO holds three items per queue, not three pipeline stages.', source: 'rtl/icu/icu_vxm/lpu_vxm_local_imem_frontend.sv; rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · u_config_fifo', tone: 'storage', x: 600, y: 30, width: 250, drillId: `${base}:config-fifo` },
    { id: 'decode', title: 'Sequential Decode', subtitle: '96-bit word → native fields', detail: 'Eight queue-local adapters decode configuration items. Complete chains require compatible Global, count and tail phase fields before a bundle is committed.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · gen_queue.u_adapter / bundle_legal', tone: 'control', x: 880, y: 30, width: 250, drillId: `${base}:decode-stage` },
    { id: 'issue', title: 'Resident Controller', subtitle: 'Complete-chain bundle · 32-bit Repeat', detail: 'The integrated controller owns the 32-bit repeat count and sole explicit Execute handshake. The verified Program path covers complete-chain FP16 programs.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · u_instruction_controller', tone: 'control', x: 1160, y: 30, width: 300, drillId: `${base}:issue` },
    { id: 'control', title: 'Config + Execute Waves', subtitle: '343-bit Config · 4-bit Execute · four rows', detail: 'The Slice registers an atomic Config wave and a separate Execute wave, each crossing four Tile rows one cycle apart. Config acceptance does not trigger Execute.', source: 'rtl/vxm/lpu_vxm_slice.sv · u_config_wave / u_execute_wave', tone: 'control', x: 600, y: 220, width: 360, drillId: `${base}:control` },
    { id: 'west', title: 'WEST Hemisphere boundary', subtitle: 'Stream inputs · shared central Tile rows', detail: 'West stream cells feed the one central four-Tile VXM Slice. The two Hemispheres are interface sides; the four Tiles are not duplicated per Hemisphere.', source: 'rtl/vxm/lpu_vxm_slice.sv · west_from_mem_*', tone: 'boundary', x: 40, y: 760, width: 260, drillId: `${base}:ingress` },
    { id: 'external', title: 'External East input', subtitle: 'Independent bridge input', detail: 'External East words enter their local hemisphere bridge output cells unchanged. They are not the Tile ALU operand input.', source: 'rtl/vxm/lpu_vxm_stream_bridge.sv · external_east_*', tone: 'boundary', x: 40, y: 1310, width: 260, drillId: `${base}:stream-bridge` },
    { id: 'bridge', title: 'Stream Bridge', subtitle: 'Pass-through + produced result + conflict', detail: 'Unconsumed West words cross to the opposite hemisphere East edge. Produced VXM words target output cells; duplicate producers set conflict_o. No FIFO or arbitration is instantiated.', source: 'rtl/vxm/lpu_vxm_stream_bridge.sv · u_stream_bridge', tone: 'data', x: 1320, y: 950, width: 250, drillId: `${base}:stream-bridge` },
    { id: 'east', title: 'EAST Hemisphere boundary', subtitle: 'east_to_mem_* · opposite side', detail: 'Bridge output returns to the East MEM interface by hemisphere/tile/stream cell. The central four Tiles are shared across both sides.', source: 'rtl/vxm/lpu_vxm_slice.sv · east_to_mem_*', tone: 'boundary', x: 1650, y: 950, width: 250, drillId: `${base}:egress` },
  ]
  const links: Link[] = [
    { from: 'program', to: 'imem', label: 'WRITE / PRIME', detail: 'The central target 4 route loads or primes one selected queue image.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · program_*', tone: 'control' },
    { from: 'imem', to: 'fifo', label: 'prefetch', detail: 'PRIME starts sequential prefetch into the private Word and Context FIFOs.', source: 'rtl/icu/icu_vxm/lpu_vxm_local_imem_frontend.sv', tone: 'control' },
    { from: 'fifo', to: 'decode', label: 'config word', detail: 'Each queue presents an item from its three-entry FU Configuration FIFO to the decoder.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · u_config_fifo / u_adapter', tone: 'control' },
    { from: 'decode', to: 'issue', label: 'complete bundle', detail: 'Only compatible, complete chains reach the resident controller.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · bundle_legal / u_instruction_controller', tone: 'control' },
    { from: 'issue', to: 'control', label: 'Config / Execute', detail: 'Complete-chain configuration and Execute use separate resident-controller handshakes.', source: 'rtl/icu/icu_vxm/lpu_vxm_subsystem.sv · u_instruction_controller; rtl/vxm/lpu_vxm_slice.sv', tone: 'control' },
    { from: 'external', to: 'bridge', label: 'external East', detail: 'Separate bridge input, not a Tile operand path.', source: 'rtl/vxm/lpu_vxm_stream_bridge.sv', tone: 'boundary' },
    { from: 'west', to: 'bridge', label: 'unconsumed pass', detail: 'West data that is not consumed crosses to the opposite hemisphere output cell.', source: 'rtl/vxm/lpu_vxm_stream_bridge.sv', tone: 'data' },
    { from: 'bridge', to: 'east', label: 'routed output', detail: 'External, pass-through and produced words share output cells with conflict detection.', source: 'rtl/vxm/lpu_vxm_stream_bridge.sv', tone: 'data' },
  ]
  for (let tile = 0; tile < tileCount; tile += 1) {
    const y = 440 + tile * 340
    cards.push({ id: `tile-${tile}`, title: `Tile ${tile} · Superlane`, subtitle: `${stages} stages × ${lanes} vertical lanes`, detail: `One generated lpu_vxm_tile_execution instance with ${stages * lanes} physical ALU positions. L0–L7 are parallel vertical lanes; each lane traverses Stage 0→${stages - 1}. Tile 0–3 form one central vertical array shared by West and East interfaces.`, source: `rtl/vxm/lpu_vxm_slice.sv · gen_tile[${tile}].u_tile`, tone: 'compute', x: 600, y, width: 300, height: 300, drillId: `${base}:tiles:tile:${tile}`, chips: Array.from({ length: lanes }, (_, lane) => `L${lane}`) })
    cards.push({ id: `lut-${tile}`, title: `Tile ${tile} · private LUT`, subtitle: '4 functions × 8 lanes × 64 entries', detail: 'Each Tile owns 32 independent logical LUT SRAMs. Reads are synchronous with Stage tags. Slice config/write ports exist, while the formal subsystem ties valid low.', source: `rtl/vxm/lpu_vxm_slice.sv · gen_lut_tile[${tile}].u_tile_lut; rtl/vxm/lpu_vxm_tile_lut.sv`, tone: 'storage', x: 1010, y: y + 60, width: 250, height: 165, drillId: `${base}:lut:tile:${tile}` })
    links.push({ from: 'control', to: `tile-${tile}`, label: `row ${tile}`, detail: `Atomic Config and explicit Execute independently reach Tile ${tile} through their registered four-row waves.`, source: 'rtl/vxm/lpu_vxm_slice.sv · u_config_wave / u_execute_wave', tone: 'control' })
    links.push({ from: 'west', to: `tile-${tile}`, label: 'selected stream', detail: `Tile ${tile} selects its input hemisphere from west_from_mem using global flow direction.`, source: 'rtl/vxm/lpu_vxm_slice.sv · stream_valid_i / stream_data_i', tone: 'data' })
    links.push({ from: `tile-${tile}`, to: `lut-${tile}`, label: 'address + stage', detail: 'Special ALU requests its private Function/Lane table with a physical Stage tag.', source: 'rtl/vxm/lpu_vxm_slice.sv · tile_lut_request_*', tone: 'storage' })
    links.push({ from: `lut-${tile}`, to: `tile-${tile}`, label: 'tagged response', detail: 'Synchronous LUT response returns to the requesting Tile and physical Stage.', source: 'rtl/vxm/lpu_vxm_slice.sv · tile_lut_response_*', tone: 'storage' })
    links.push({ from: `tile-${tile}`, to: 'bridge', label: 'produced result', detail: `Tile ${tile} output is mapped to bridge produced cells; a contested cell raises conflict.`, source: 'rtl/vxm/lpu_vxm_slice.sv · produced_valid / produced_data', tone: 'data' })
  }
  return { cards, links, title: 'VXM · Architecture Overview', metrics: ['8 × 256 × 96-bit local iMEM (default)', '2 four-row control waves', `${tileCount} shared central Tiles`, `${tileCount * stages * lanes} ALU positions`, `${tileCount * 4 * lanes} logical LUT SRAMs`], note: 'West 与 East 是横向分开的接口侧；中央共享的 Tile 0–3 纵向排列，每个 Tile 的 L0–L7 也纵向列出。正式 Program 路径已验证完整 FP16 链。' }
}

const colors: Record<Tone, string> = { control: '#8659bf', data: '#3678bf', storage: '#3f9375', compute: '#c48b20', boundary: '#6c88a6', caution: '#be5a56' }

export default function FuArchitectureOverview({ kind, block, nodes, onNavigate, onSelectNode, onReady, onViewportChange }: Props) {
  const content = useMemo(() => diagram(kind, block, nodes), [kind, block, nodes])
  const [selection, setSelection] = useState<{ title: string; detail: string; source: string; drillId?: string; subtitle?: string; from?: string; to?: string } | null>(null)
  const detailNode = selection?.drillId ? nodes.get(selection.drillId) : undefined
  const connected = selection && !selection.from ? content.links.filter((link) => link.from === content.cards.find((card) => card.title === selection.title)?.id || link.to === content.cards.find((card) => card.title === selection.title)?.id) : []
  const cards = useMemo<Node[]>(() => content.cards.map((card) => ({ id: card.id, type: 'default', position: { x: card.x, y: card.y }, sourcePosition: Position.Right, targetPosition: Position.Left, data: { label: <div className={`fu-overview-card tone-${card.tone}`} style={{ width: card.width ?? 300, minHeight: card.height ?? 120 }}><span>{card.subtitle}</span><strong>{card.title}</strong>{card.chips && <div className={`fu-overview-chips ${kind === 'vxm' && card.id.startsWith('tile-') ? 'vxm-vertical-lanes' : ''}`}>{card.chips.map((chip) => kind === 'mem' && card.drillId && /^G\d+$/.test(chip) ? <button type="button" key={chip} title={`进入 ${chip}`} onClick={(event) => { event.stopPropagation(); const groupId = `${card.drillId}:group:${Number(chip.slice(1))}`; if (nodes.has(groupId)) onNavigate(groupId) }}>{chip}</button> : <i key={chip}>{chip}</i>)}</div>}<small>{card.drillId ? '点击查看 · 可下钻' : '点击查看结构'}</small></div> }, style: { border: 'none', padding: 0, background: 'transparent', boxShadow: 'none', width: card.width ?? 300 } })), [content, kind, nodes, onNavigate])
  const edges = useMemo<Edge[]>(() => content.links.map((link, index) => ({ id: `link-${index}`, source: link.from, target: link.to, type: 'smoothstep', label: link.label, markerEnd: { type: MarkerType.ArrowClosed, color: colors[link.tone] }, animated: false, style: { stroke: colors[link.tone], strokeWidth: 3, strokeDasharray: link.dashed ? '8 6' : undefined }, labelStyle: { fill: '#102b59', fontSize: 17, fontWeight: 700 }, labelBgStyle: { fill: '#fff', fillOpacity: .94 }, labelBgPadding: [8, 5] })), [content])
  return <section className={`fu-architecture-overview fu-${kind}`} data-fu-overview={kind}>
    {kind === 'mem' && <header className="fu-overview-heading"><div><span>L2 · FUNCTIONAL ARCHITECTURE</span><h2>{content.title}</h2><p>{content.note}</p></div><div className="fu-overview-metrics">{content.metrics.map((metric) => <b key={metric}>{metric}</b>)}</div></header>}
    <div className="fu-overview-body">
      <div className="fu-overview-flow" role="application" aria-label={`${kind.toUpperCase()} architecture diagram`}>
        <ReactFlow nodes={cards} edges={edges} fitView fitViewOptions={{ padding: .12, maxZoom: 1 }} minZoom={.3} maxZoom={2} nodesDraggable={false} nodesConnectable={false} elementsSelectable panOnDrag zoomOnScroll onInit={onReady} onMoveEnd={(_, viewport) => onViewportChange(viewport)} onNodeClick={(_, node) => {
          const item = content.cards.find((card) => card.id === node.id)
          if (!item) return
          if ((kind === 'vxm' || kind === 'sxm') && item.drillId && nodes.has(item.drillId)) {
            onSelectNode(item.drillId)
            onNavigate(item.drillId)
          } else setSelection(item)
        }} onEdgeClick={(_, edge) => { const item = content.links[Number(edge.id.slice(5))]; if (item) setSelection({ title: item.label, detail: item.detail, source: item.source, from: content.cards.find((card) => card.id === item.from)?.title ?? item.from, to: content.cards.find((card) => card.id === item.to)?.title ?? item.to }) }}><Background gap={24} size={1} color="#d6e2ef" /></ReactFlow>
      </div>
      <aside className="fu-overview-inspector"><span>INSPECTOR</span>{selection ? <><h3>{selection.title}</h3><p>{selection.detail}</p>{selection.from && <div><b>连接方向</b><code>{selection.from} → {selection.to}</code></div>}{selection.subtitle && <div><b>参数 / 规模</b><code>{selection.subtitle}</code></div>}{detailNode?.rtlModuleRefs.length ? <div><b>RTL 模块</b><code>{detailNode.rtlModuleRefs.join(' · ')}</code></div> : null}{detailNode?.rtlInstanceRefs.length ? <div><b>实例路径</b><code>{detailNode.rtlInstanceRefs.map((ref) => ref.rtlPath ?? ref.instanceSelector).join(' · ')}</code></div> : null}{detailNode?.parameterRefs.length ? <div><b>当前参数</b><code>{detailNode.parameterRefs.slice(0, 6).map((ref) => `${ref.name}=${ref.value ?? ref.expression}`).join(' · ')}</code></div> : null}{connected.length > 0 && <div><b>输入 / 输出接口</b><code>{connected.map((link) => `${content.cards.find((card) => card.id === link.from)?.title ?? link.from} → ${content.cards.find((card) => card.id === link.to)?.title ?? link.to}: ${link.label}`).join('； ')}</code></div>}<div><b>RTL 来源</b><code>{selection.source}</code></div>{selection.drillId && nodes.has(selection.drillId) && <button onClick={() => { onSelectNode(selection.drillId!); onNavigate(selection.drillId!) }}>进入详细视图 →</button>}</> : <><h3>选择模块或连接</h3><p>点击方框查看职责和 RTL 来源；点击箭头查看接口语义。拖动画布平移，使用顶部按钮缩放。</p></>}</aside>
    </div>
  </section>
}
