import { useState } from 'react'
import AnimationControls, { useAnimationClock } from './AnimationControls'
import {
  blockName, diagonalBlocks, finalBlock, readOffset, resultAddress, rotateShift,
  rotateSource, scratchAddress, SXM_BLOCK_LANES, SXM_SUPERLANES, SXM_TEST_ROWS,
  writeOffset,
} from '../lib/sxm-mem-transpose'

type Level = 'block' | 'vector' | 'element'
type MatrixKind = 'source' | 'local' | 'scratch' | 'result'
const stages = [
  { name: 'LocalTranspose', owner: 'SXM T Queue', max: 16 },
  { name: 'Write to Scratch', owner: 'MEM Write', max: 16 },
  { name: 'DiagonalRead', owner: 'MEM', max: 4 },
  { name: 'VectorRotate', owner: 'SXM P Queue', max: 4 },
  { name: 'DiagonalWrite', owner: 'MEM', max: 4 },
  { name: 'Final Result', owner: 'MEM Result', max: 16 },
] as const
const sls = Array.from({ length: SXM_SUPERLANES }, (_, index) => index)
const lanes = Array.from({ length: SXM_BLOCK_LANES }, (_, index) => index)

export default function SxmMemTransposeExplorer() {
  const [stageIndex, setStageIndex] = useState(0)
  const [h, setH] = useState(1)
  const [level, setLevel] = useState<Level>('block')
  const [focus, setFocus] = useState<[number, number]>([1, 2])
  const [focusSl, setFocusSl] = useState<number | null>(null)
  const stage = stages[stageIndex]
  const clock = useAnimationClock(stage.max)
  const frame = clock.step
  const diagonal = diagonalBlocks(h)
  const byDestination = [...diagonal].sort((a, b) => a.destinationSl - b.destinationSl)
  const changeStage = (next: number) => { clock.reset(); setStageIndex(next); setFocusSl(null) }
  const changeH = (next: number) => { clock.reset(); setH(next); setFocusSl(null) }
  const focusName = blockName(...focus)

  const matrix = (kind: MatrixKind, title: string) => <div className={`sxm-cmodel-matrix ${kind}`}>
    <header><b>{title}</b><span>行：{kind === 'source' || kind === 'local' ? 'block row' : 'SRAM 行偏移'} · 列：SL0–SL3</span></header>
    <div className="sxm-cmodel-grid" role="group" aria-label={title}>{sls.flatMap((row) => sls.map((column) => {
      const selected = kind === 'result' ? focus[0] === column && focus[1] === row : focus[0] === row && focus[1] === column
      const diag = kind === 'scratch' && row === readOffset(h, column)
      const currentWrite = kind === 'result' && diagonal.some((item) => item.resultRow === row && item.resultColumn === column)
      const currentIndex = byDestination.findIndex((item) => item.resultRow === row && item.resultColumn === column)
      const previousDiagonals = Array.from({ length: h }, (_, index) => diagonalBlocks(index)).flat()
      const written = kind === 'result' && ((stageIndex === 5 && row * SXM_SUPERLANES + column < frame) || (stageIndex === 4 && (previousDiagonals.some((item) => item.resultRow === row && item.resultColumn === column) || (currentIndex >= 0 && currentIndex < frame))))
      const scratchStored = kind === 'scratch' && (stageIndex >= 2 || (stageIndex === 1 && row * SXM_SUPERLANES + column < frame))
      const localDone = kind === 'local' && (stageIndex > 0 || frame === 16)
      const visible = kind === 'source' || (kind === 'local' && localDone) || scratchStored || written
      const label = kind === 'result' ? finalBlock(row, column) : `${blockName(row, column)}${kind === 'source' ? '' : 'ᵀ'}`
      const mapped: [number, number] = kind === 'result' ? [column, row] : [row, column]
      return <button key={`${row}-${column}`} type="button" className={`${visible ? 'filled' : ''} ${selected ? 'selected' : ''} ${diag && (stageIndex === 2 || stageIndex === 3) ? 'diagonal' : ''} ${currentWrite && stageIndex === 4 ? 'diagonal' : ''}`} onMouseEnter={() => setFocus(mapped)} onFocus={() => setFocus(mapped)} onClick={() => setFocus(mapped)} title={`${label}；来自 ${blockName(...mapped)}`}><small>{row},{column}</small><strong>{visible ? label : '·'}</strong></button>
    }))}</div>
  </div>

  const element = (animated: boolean) => <div className="sxm-cmodel-element">
    <header><b>单个 8×8：{focusName} → {focusName}ᵀ</b><span>输入 8 行；按原块列 q=0…7 输出 8 个向量</span></header>
    <div className="sxm-cmodel-element-pair"><div><b>输入：逐行采集</b><div className="sxm-cmodel-element-grid">{lanes.flatMap((row) => lanes.map((col) => <span key={`${row}-${col}`} className={`${!animated || row < Math.min(frame, 8) ? 'filled' : ''} ${animated && row === frame - 1 ? 'active' : ''}`}>{!animated || row < Math.min(frame, 8) ? `x${row}${col}` : '·'}</span>))}</div></div><div className="sxm-cmodel-element-arrow">→</div><div><b>输出：逐列吐出</b><div className="sxm-cmodel-element-grid">{lanes.flatMap((q) => lanes.map((lane) => <span key={`${q}-${lane}`} className={`${!animated || q < Math.max(0, frame - 8) ? 'filled' : ''} ${animated && q === frame - 9 ? 'active' : ''}`}>{!animated || q < Math.max(0, frame - 8) ? `x${lane}${q}` : '·'}</span>))}</div></div></div>
    <p>输出向量 q 的 lane l 来自输入 x[l,q]。只交换块内行列；块 {focusName} 的全矩阵坐标始终不变。</p>
  </div>

  const vectors = (animate: boolean) => <div className="sxm-cmodel-vectors">
    <header><b>4 个 Superlane · 每个携带完整 8-lane 向量</b><span>h={h} · shift={rotateShift(h)}</span></header>
    <div className="sxm-cmodel-vector-columns"><div><b>输入 / DiagonalRead</b>{diagonal.map((item) => <button type="button" key={item.sourceSl} className={focusSl === item.sourceSl ? 'active' : ''} onMouseEnter={() => setFocusSl(item.sourceSl)} onFocus={() => setFocusSl(item.sourceSl)} onMouseLeave={() => setFocusSl(null)}><strong>SL{item.sourceSl} · {item.sourceBlock}ᵀ</strong><span>{lanes.map((lane) => <i key={lane}>v{lane}</i>)}</span></button>)}</div><div className="sxm-cmodel-vector-links"><b>VectorRotate</b><svg viewBox="0 0 170 304" role="img" aria-label={`h=${h} 时四条 Superlane 向量旋转路径`}><defs><marker id="sxm-vector-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M 0 0 L 10 5 L 0 10 z" fill="#7955a5" /></marker></defs>{diagonal.map((item) => <line key={item.sourceSl} x1="6" y1={38 + item.sourceSl * 77} x2="160" y2={38 + item.destinationSl * 77} markerEnd="url(#sxm-vector-arrow)" className={`${focusSl === item.sourceSl ? 'active' : ''} ${!animate || item.destinationSl < frame ? 'filled' : ''}`} onMouseEnter={() => setFocusSl(item.sourceSl)} onMouseLeave={() => setFocusSl(null)}><title>SL{item.sourceSl} → SL{item.destinationSl}</title></line>)}</svg></div><div><b>输出 / DiagonalWrite</b>{byDestination.map((item) => <button type="button" key={item.destinationSl} className={`${focusSl === item.sourceSl ? 'active' : ''} ${!animate || item.destinationSl < frame ? 'filled' : ''}`} onMouseEnter={() => setFocusSl(item.sourceSl)} onFocus={() => setFocusSl(item.sourceSl)} onMouseLeave={() => setFocusSl(null)}><strong>SL{item.destinationSl} ← SL{item.sourceSl}</strong><span>{lanes.map((lane) => <i key={lane}>{!animate || item.destinationSl < frame ? `v${lane}` : '·'}</i>)}</span></button>)}</div></div>
    <p>旋转的是整个 8-lane 向量段；向量内部的 v0–v7 顺序不变。悬停任一端会高亮对应连线和另一端。</p>
  </div>

  return <section className="sxm-cmodel" data-sxm-view="cmodel-mem-transpose" data-level={level}>
    <header className="sxm-view-heading"><div><span>CMODEL · MEM-MEDIATED FULL MATRIX TRANSPOSE</span><h3>局部块转置 + MEM 中转 + 跨 Superlane 重排</h3></div><dl><div><dt>MATRIX</dt><dd>32×32</dd></div><div><dt>BLOCKS</dt><dd>4×4 · 8×8</dd></div><div><dt>SUPERLANES</dt><dd>4</dd></div></dl></header>
    <div className="sxm-cmodel-overview" aria-label="完整矩阵转置数据流">{['Source Matrix / MXM Output', 'SXM T · LocalTranspose', 'MEM · Scratch SRAM', 'MEM · DiagonalRead', 'SXM P · VectorRotate', 'MEM · DiagonalWrite', 'Result Matrix'].map((name, index) => <div key={name} className={stageIndex === Math.max(0, index - 1) ? 'active' : ''}><b>{name}</b>{index < 6 && <i>→</i>}</div>)}</div>
    <nav className="sxm-cmodel-steps" aria-label="矩阵转置步骤">{stages.map((item, index) => <button type="button" key={item.name} className={stageIndex === index ? 'active' : ''} onClick={() => changeStage(index)}><small>STEP {index + 1} · {item.owner}</small><strong>{item.name}</strong></button>)}</nav>
    <div className="sxm-cmodel-toolbar"><div><b>对角线 h</b>{sls.map((item) => <button type="button" key={item} className={h === item ? 'active' : ''} onClick={() => changeH(item)}>h={item}</button>)}</div><div><b>显示级别</b>{([['block', 'Block View'], ['vector', 'Vector View'], ['element', 'Element View']] as const).map(([key, label]) => <button type="button" key={key} className={level === key ? 'active' : ''} onClick={() => setLevel(key)}>{label}</button>)}</div></div>
    <AnimationControls step={frame} maxStep={stage.max} playing={clock.playing} speed={clock.speed} cycleLabel={`${stage.name} · ${frame}/${stage.max}`} onPlayingChange={clock.setPlaying} onSpeedChange={clock.setSpeed} onStepChange={clock.move} onReset={clock.reset} />

    {stageIndex === 0 && <div className="sxm-cmodel-stage"><div className="sxm-cmodel-two">{matrix('source', '原矩阵 · Brc')}{matrix('local', '局部转置 · Brcᵀ（块位置不动）')}</div>{element(true)}<p className="sxm-cmodel-callout">当前帧：{frame <= 8 ? `输入第 ${Math.max(0, frame)} / 8 行` : `输出第 ${frame - 8} / 8 列`}。T Queue 的 LocalTranspose 只改变每个 8×8 block 内部的行列；全矩阵中的 4×4 block 位置不交换。</p></div>}
    {stageIndex === 1 && <div className="sxm-cmodel-stage"><div className="sxm-cmodel-address"><span>Source Row 区 <b>{SXM_TEST_ROWS.source}–31</b></span><span className="active">Scratch Row 区 <b>{SXM_TEST_ROWS.scratch}–67</b></span><span>Result Row 区 <b>{SXM_TEST_ROWS.result}–103</b></span></div><div className="sxm-cmodel-two">{matrix('local', 'LocalTranspose 输出')}{matrix('scratch', `MEM Scratch · 已写入 ${frame}/16 block`)}</div><p className="sxm-cmodel-callout">Scratch 是 MEM 现有 SRAM 地址空间中分配的中转区域。当前写入 {frame}/16 个 Brcᵀ；尚未交换 block 位置。示例行号来自 CMODEL 子系统测试，不是固定硬件分区。块内列 q 在 Scratch 的行地址为 36 + 4q + r，物理 SL 为 c。</p></div>}
    {stageIndex === 2 && <div className="sxm-cmodel-stage"><div className="sxm-cmodel-two">{matrix('scratch', `Scratch · h=${h} 对角线高亮`)}<div className="sxm-cmodel-table"><h4>DiagonalRead · h={h}</h4><p>SL0 初始偏移 = (−h mod 4) = {readOffset(h, 0)}；后续 SL 每层 +1 再 mod 4。</p>{diagonal.map((item) => <div key={item.sourceSl} className={item.sourceSl < frame ? 'active' : ''}><b>SL{item.sourceSl}</b><span>偏移 {item.scratchRow} · q0 行 {scratchAddress(0, item.scratchRow)}</span><strong>{item.sourceSl < frame ? `${item.sourceBlock}ᵀ` : '待读'}</strong></div>)}</div></div><p className="sxm-cmodel-callout">MEM 按地址选择 Scratch 的四个向量，读取并不交换向量所在的 Superlane。q=0 的 SRAM 行例子：{diagonal.map((item) => `SL${item.sourceSl}→${scratchAddress(0, item.scratchRow)}`).join(' · ')}。</p></div>}
    {stageIndex === 3 && <div className="sxm-cmodel-stage">{vectors(true)}<div className="sxm-cmodel-table"><h4>shift = (4 − h) mod 4 = {rotateShift(h)}</h4>{byDestination.map((item) => <div key={item.destinationSl} className={item.destinationSl < frame ? 'active' : ''}><b>dest SL{item.destinationSl}</b><span>← src SL{rotateSource(h, item.destinationSl)}</span><strong>{item.sourceBlock}ᵀ</strong></div>)}</div><p className="sxm-cmodel-callout">SXM P Queue 的 VectorRotate 才执行跨 Superlane 交换：dest d ← src (d − shift) mod 4。h=1 时 shift=3：SL0→SL3、SL1→SL0、SL2→SL1、SL3→SL2。</p></div>}
    {stageIndex === 4 && <div className="sxm-cmodel-stage"><div className="sxm-cmodel-two">{matrix('result', `Result · h=${h} 正在写入`)}<div className="sxm-cmodel-table"><h4>DiagonalWrite · h={h}</h4><p>目标 SL0 的初始写偏移 = h；每层 +1 再 mod 4。</p>{byDestination.map((item) => <div key={item.destinationSl} className={item.destinationSl < frame ? 'active' : ''}><b>SL{item.destinationSl}</b><span>偏移 {writeOffset(h, item.destinationSl)} · q0 行 {resultAddress(0, item.resultRow)}</span><strong>{item.destinationSl < frame ? `${item.sourceBlock}ᵀ → Result[${item.resultRow},${item.resultColumn}]` : '待写'}</strong></div>)}</div></div><p className="sxm-cmodel-callout">MEM 负责目标地址和写回；q=0 的行地址为 72 + 4q + 写偏移。例如 {byDestination.map((item) => `SL${item.destinationSl}→${resultAddress(0, item.resultRow)}`).join(' · ')}。当前图将 h 之前的对角线视为已完成。</p></div>}
    {stageIndex === 5 && <div className="sxm-cmodel-stage"><div className="sxm-cmodel-three">{matrix('source', '原始 Brc')}{matrix('local', '局部 Brcᵀ · 原位')}{matrix('result', `最终 Bcrᵀ · ${frame}/16`)}</div><p className="sxm-cmodel-callout">最终 Result[row,col] = Source[col,row]ᵀ。选中 {focusName} 时，局部转置仍在原位；最终到 Result[{focus[1]},{focus[0]}]。CMODEL 测试逐字节验证了该布局。</p></div>}

    {level === 'vector' && stageIndex !== 3 && vectors(false)}
    {level === 'element' && stageIndex !== 0 && element(false)}
    <footer className="sxm-cmodel-scope"><b>实现范围</b><span>这是当前 CMODEL 的 LocalTranspose → MEM Scratch → DiagonalRead → VectorRotate → DiagonalWrite 子系统测试路径。动画帧表示数据变化顺序，不是逐周期波形。文档仍保留整块 FIFO Transpose 默认通路；此图不声称 RTL T/P 数值执行器已接入。</span></footer>
  </section>
}
