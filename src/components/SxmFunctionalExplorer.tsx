import { useState } from 'react'
import AnimationControls, { useAnimationClock } from './AnimationControls'
import SxmMemTransposeExplorer from './SxmMemTransposeExplorer'
import type { ArchitectureDrillNode, PhysicalFunctionalBlock } from '../types'

interface Props {
  block: PhysicalFunctionalBlock
  current: ArchitectureDrillNode
  onSelectNode: (id: string) => void
}

function NativeProgramBoundary() {
  const clock = useAnimationClock(10)
  const events = [
    { at: 0, table: 'EAST T', label: 'T 发射' },
    { at: 2, table: 'EAST T / WEST P', label: 'T/P 同拍发射' },
    { at: 4, table: 'EAST T / WEST P', label: 'T/P 同拍发射' },
    { at: 6, table: 'WEST P', label: 'P 发射' },
    { at: 9, table: 'WEST P', label: 'P 发射' },
  ]
  const phase = events.find((event) => event.at === clock.step)?.label ?? '等待下一个绝对周期'
  return <section className="sxm-lab-view sxm-native-view" data-sxm-view="native-program">
    <header className="sxm-view-heading"><div><span>VMODEL · FORMAL INSTRUCTION BOUNDARY</span><h3>R6 → T/P local iMEM → Decode / Schedule → 顶层发射接口</h3></div><dl><div><dt>HEMISPHERES</dt><dd>2</dd></div><div><dt>LOCAL iMEMs</dt><dd>4 × 2048</dd></div><div><dt>WIDTH</dt><dd>96 bit</dd></div></dl></header>
    <AnimationControls step={clock.step} maxStep={clock.maxStep} playing={clock.playing} speed={clock.speed} cycleLabel={`C${clock.step} · ${phase}`} onPlayingChange={clock.setPlaying} onSpeedChange={clock.setSpeed} onStepChange={clock.move} onReset={clock.reset} />
    <div className="sxm-native-flow">
      <article><strong>R6 tail Relay</strong><span>Target 5 T / Target 6 P</span><small>Program load</small></article>
      <article className="active"><strong>T iMEM + Macro Frontends</strong><span>96-bit iMEM · sibling instances</span><small>Fetch → Decode → Schedule</small></article>
      <article className="active"><strong>P iMEM + Macro Frontends</strong><span>96-bit iMEM · sibling instances</span><small>independent schedule</small></article>
      <article className={events.some((event) => event.at === clock.step) ? 'active' : ''}><strong>T/P issue</strong><span>ready / valid / operand / cycle</span><small>same-cycle issue supported</small></article>
      <article><strong>Execution boundary</strong><span>top-level port only</span><small>numeric executor not integrated</small></article>
    </div>
    <div className="sxm-native-timeline" aria-label="T/P issue regression example timeline">{events.map((event) => <div key={`${event.table}-${event.at}`} className={clock.step === event.at ? 'active' : clock.step > event.at ? 'complete' : ''}><b>C{event.at}</b><strong>{event.label}</strong><span>{event.table}</span></div>)}</div>
    <aside className="sxm-cycle-note"><b>范围说明：</b>该动画只展示 VMODEL 顶层 T/P 指令发射。当前 RTL 未把 T/P 数值执行器、MEM 中转完整矩阵转置接到这条接口；不能将 CMODEL 子系统测试视为 RTL 数值链已完成。</aside>
  </section>
}

export default function SxmFunctionalExplorer({ block, current, onSelectNode }: Props) {
  const [view, setView] = useState<'cmodel' | 'rtl'>('cmodel')
  return <div className="sxm-explorer" data-sxm-root={current.id}>
    <header className="sxm-hero"><div><span>SXM · CURRENT CMODEL FLOW</span><h2>{block.displayName} · MEM 中转矩阵转置</h2><p>沿 CMODEL 子系统测试中的流程，观察 LocalTranspose 如何做块内转置、MEM 如何暂存和组织对角线地址、VectorRotate 如何交换完整的 8-lane 向量段，并最终形成 32×32 转置结果。</p></div><div className="sxm-status-stack"><b>CMODEL SUBSYSTEM TEST</b><span>MEM-mediated path</span><i>RTL numeric executor: not integrated</i></div></header>
    <nav className="sxm-tabs" aria-label="SXM 数据通路视图"><button className={view === 'cmodel' ? 'active' : ''} onClick={() => setView('cmodel')}>CMODEL · 完整矩阵转置</button><button className={view === 'rtl' ? 'active' : ''} onClick={() => setView('rtl')}>RTL · T/P 发射边界</button></nav>
    {view === 'cmodel' ? <SxmMemTransposeExplorer /> : <NativeProgramBoundary />}
    <section className="sxm-evidence-panel"><header><span>SOURCE EVIDENCE</span><h3>当前模型实现与验证范围</h3></header><div><article><b>include/ftlpu/sxm/instruction.hpp</b><span>LocalTranspose / VectorRotate 指令及流操作数</span></article><article><b>include/ftlpu/sxm/slice.hpp</b><span>逐 SL 采集、块内转置、整向量旋转</span></article><article><b>include/ftlpu/mem/mem_array.hpp</b><span>DiagonalRead / DiagonalWrite 的行地址逐 SL 递增并取模</span></article><article><b>tests/subsystem/sxm/mem_vector_rotate_test.cpp</b><span>Source → Scratch → Result 的字节值、地址、周期与完整转置检查</span></article></div><p>docs/sxm_instruction_status.md 同时记录整块 FIFO Transpose 默认通路和 MEM 中转可选路径。本教学图选择后者作为主线，不表示旧路径已被移除。</p><button onClick={() => onSelectNode(current.id)}>查看当前 SXM 节点 Inspector</button></section>
  </div>
}
