export type IsaFu = 'MEM' | 'MXM' | 'VXM' | 'SXM'
export const isaCatalogReviewedAt = '2026-11-25'
export type IsaRepository = 'VMODEL' | 'CMODEL' | 'SOFTWARE'
export type IsaStatus = 'MATCH' | 'PARTIAL' | 'NOT_IMPLEMENTED' | 'NOT_INTEGRATED' | 'UNVERIFIED'

export interface IsaEvidence {
  repo: IsaRepository
  path: string
  line: number
  symbol: string
  detail: string
}

export interface IsaField {
  name: string
  bits: string
  width: number
  signed: boolean
  meaning: string
  choices?: { value: string; label: string }[]
  evidence: IsaEvidence[]
}

export interface IsaInstruction {
  id: string
  fu: IsaFu
  name: string
  kind: string
  width: string
  opcode: string
  status: IsaStatus
  version: string
  summary: string
  path: string[]
  fields: IsaField[]
  evidence: IsaEvidence[]
  example?: { word: string; source: string; meaning: string }
  caution?: string
}

const rtl = (path: string, line: number, symbol: string, detail: string): IsaEvidence => ({ repo: 'VMODEL', path, line, symbol, detail })
const cmodel = (path: string, line: number, symbol: string, detail: string): IsaEvidence => ({ repo: 'CMODEL', path, line, symbol, detail })
const software = (path: string, line: number, symbol: string, detail: string): IsaEvidence => ({ repo: 'SOFTWARE', path, line, symbol, detail })
const memDecode = rtl('rtl/core/lpu_isa_decode.sv', 11, 'lpu_mem_instruction_decode', 'MEM64 位域和合法性判断')
const memPkg = rtl('rtl/core/lpu_pkg.sv', 188, 'MEM_READ / MEM_WRITE', 'MEM opcode 枚举')
const memCodec = cmodel('include/ftlpu/core/instruction_codec.hpp', 210, 'encode_mem_instruction', 'CModel 原生 MEM 编码')
const memSoftware = software('compiler/src/Target/CommandBinary.cpp', 852, 'encode_mem_instruction', '编译器调用 MEM 编码器')
const memTb = rtl('sim/tb/lpu_mem_isa_compat_tb.sv', 138, 'make_instruction', 'Testbench 以字段参数构造真实 READ / WRITE 输入；页面字值由该函数计算')
const memField = (name: string, bits: string, width: number, meaning: string, signed = false): IsaField => {
  const lineByName: Record<string, [number, number]> = {
    '高位保留': [17, 252], preserve_stream: [16, 241], '保留': [18, 252],
    address: [15, 240], map_stream: [14, 239], stream: [13, 238], opcode: [12, 237],
  }
  const [rtlLine, cmodelLine] = lineByName[name]
  return { name, bits, width, signed, meaning, evidence: [
    rtl('rtl/core/lpu_isa_decode.sv', rtlLine, 'lpu_mem_instruction_decode', `${name} 在 RTL 中的位段与检查`),
    cmodel('include/ftlpu/core/instruction_codec.hpp', cmodelLine, 'encode_mem_instruction', `${name} 在 CModel 编码中的对应位置`),
  ] }
}
const memFields: IsaField[] = [
  memField('高位保留', '[63:32]', 32, '必须为 0'),
  memField('preserve_stream', '[31]', 1, 'WRITE 可保留流；READ 必须为 0'),
  memField('保留', '[30:28]', 3, '必须为 0'),
  memField('address', '[27:15]', 13, 'MEM SRAM 行地址，单位：Row（CModel 编码器按 SRAM depth rows 限幅）'),
  memField('map_stream', '[14:9]', 6, '映射流编号，单位：Stream'),
  memField('stream', '[8:3]', 6, '数据流编号，单位：Stream'),
  memField('opcode', '[2:0]', 3, 'READ=0、WRITE=1、GATHER=3、SCATTER=4'),
]
const mxmPkg = rtl('rtl/icu/icu_mxm/lpu_mxm_isa_pkg.sv', 5, 'lpu_mxm_isa_pkg', '五个队列分别定义原生 payload，队列身份决定操作')
const mxmMacro = rtl('rtl/icu/icu_mxm/lpu_mxm_macro_decoder_core.sv', 255, 'lpu_mxm_macro_decoder_core', '128-bit packed-v1 Control 合法性')
const mxmField = (name: string, bits: string, width: number, meaning: string, evidence = mxmPkg): IsaField => ({ name, bits, width, signed: false, meaning, evidence: [evidence] })
const mxmChoiceField = (name: string, bits: string, width: number, meaning: string, choices: IsaField['choices'], evidence = mxmPkg): IsaField => ({
  ...mxmField(name, bits, width, meaning, evidence), choices,
})
const vxmPkg = rtl('rtl/core/lpu_pkg.sv', 54, 'VXM_Q*_INSTRUCTION_WIDTH', 'Q0–Q7 原生宽度依队列变化')
const vxmDecode = rtl('rtl/vxm/lpu_vxm_local_decoder.sv', 61, 'lpu_vxm_local_decoder', '依 LOCAL_QUEUE 解码 opcode 与 operand source')
const vxmField = (name: string, bits: string, width: number, meaning: string): IsaField => ({ name, bits, width, signed: false, meaning, evidence: [vxmDecode] })
const sxmNative = rtl('rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv', 3, 'lpu_sxm_tp_program_frontend', '正式 T/P Program 入口；Target 5/6 分别装载独立 96-bit iMEM')
const sxmField = (name: string, bits: string, width: number, meaning: string, line: number): IsaField => ({ name, bits, width, signed: false, meaning, evidence: [rtl('rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv', line, 'lpu_sxm_tp_program_frontend', `${name} 原生位段接线`)] })
const sxmCmodel = cmodel('include/ftlpu/sxm/instruction.hpp', 11, 'SxmInstruction', 'CModel typed 指令枚举')

export const isaInstructions: IsaInstruction[] = [
  ...([['READ', '0', '从 MEM 向数据流读取；READ 禁止 preserve_stream。'], ['WRITE', '1', '把数据流写入 MEM；可使用 preserve_stream。'], ['GATHER', '3', 'RTL 识别该 opcode，但 implemented_o=0。'], ['SCATTER', '4', 'RTL 识别该 opcode，但 implemented_o=0。']] as const).map(([name, opcode, summary]) => ({
    id: `mem-${name.toLowerCase()}`, fu: 'MEM' as const, name, kind: 'Native MEM64', width: '64 bit（有效低 32 bit）', opcode, status: (Number(opcode) < 2 ? 'PARTIAL' : 'NOT_IMPLEMENTED') as IsaStatus, version: 'CURRENT · local workspace', summary,
    path: ['MEM64 instruction', 'lpu_mem_instruction_decode', 'READ / WRITE issue', 'MEM execution'], fields: memFields, evidence: [memPkg, memDecode, memCodec, memSoftware, name === 'READ' ? rtl('sim/tb/lpu_mem_isa_compat_tb.sv', 155, 'make_instruction', 'READ 字段构造实例') : memTb],
    example: name === 'READ' ? { word: '0x0000000000028018', source: 'sim/tb/lpu_mem_isa_compat_tb.sv:155', meaning: 'READ · stream=3 · address=5 Row' } : name === 'WRITE' ? { word: '0x000000000002a639', source: 'sim/tb/lpu_mem_isa_compat_tb.sv:138', meaning: 'WRITE · stream=7 · map_stream=19 · address=5 Row' } : undefined,
    caution: Number(opcode) < 2 ? '三端均有编码入口；系统级兼容未由本页测试证明。READ1D/2D/3D 属于更高层控制或展开，不能直接等同该 opcode。' : 'RTL implemented_o=0；CModel 对象存在不代表硬件可执行。',
  })),
  { id: 'mxm-load', fu: 'MXM', name: 'LOAD', kind: 'Frontend queue payload', width: '2 bit', opcode: '由 LOAD 队列决定', status: 'PARTIAL', version: 'CURRENT · local workspace', summary: '选择权重缓冲和矩阵/列装载模式；一次 launch 对应一个 beat。', path: ['MXM LOAD queue', 'Macro/native frontend', 'load controller'], fields: [
    mxmChoiceField('weight_buffer', '[1]', 1, '选择写入的权重双缓冲', [{ value: '0', label: '权重 Buffer 0' }, { value: '1', label: '权重 Buffer 1' }]),
    mxmChoiceField('column_mode', '[0]', 1, '装载模式', [{ value: '0', label: 'MATRIX' }, { value: '1', label: 'COLUMN' }]),
  ], evidence: [mxmPkg, mxmMacro] },
  { id: 'mxm-compute', fu: 'MXM', name: 'COMPUTE', kind: 'Frontend queue payload', width: '7 bit', opcode: '由 COMPUTE 队列决定', status: 'PARTIAL', version: 'CURRENT · local workspace', summary: '选择 activation stream 与权重缓冲，发射一次计算 beat。', path: ['MXM COMPUTE queue', 'Macro/native frontend', 'compute issue', 'SC array'], fields: [
    mxmField('activation_stream', '[6:1]', 6, '激活流编号，单位：Stream'),
    mxmChoiceField('weight_buffer', '[0]', 1, '选择计算时读取的权重双缓冲', [{ value: '0', label: '权重 Buffer 0' }, { value: '1', label: '权重 Buffer 1' }]),
  ], evidence: [mxmPkg, mxmMacro] },
  { id: 'mxm-dequant', fu: 'MXM', name: 'DEQUANT', kind: 'Frontend queue payload', width: '1 bit', opcode: '由 DEQUANT 队列决定', status: 'PARTIAL', version: 'CURRENT · local workspace', summary: '选择反量化读取的参数 Bank；独立于权重缓冲选择。', path: ['MXM DEQUANT queue', 'Macro/native frontend', 'dequant issue'], fields: [
    mxmChoiceField('param_buffer', '[0]', 1, '选择反量化读取的参数 Bank（scale / zero）', [{ value: '0', label: '参数 Bank 0' }, { value: '1', label: '参数 Bank 1' }], rtl('rtl/mxm/lpu_mxm_weight_dequant_pipe.sv', 154, 'param_scale_q / param_zero_q', '以 param_buffer_i 索引参数 Bank 读取 scale 与 zero')),
  ], evidence: [mxmPkg, mxmMacro] },
  { id: 'mxm-param', fu: 'MXM', name: 'PARAM LOAD', kind: 'Frontend queue payload', width: '1 bit', opcode: '由 PARAM LOAD 队列决定', status: 'PARTIAL', version: 'CURRENT · local workspace', summary: '选择写入参数的 Bank；独立于权重缓冲选择。', path: ['MXM PARAM LOAD queue', 'Macro/native frontend', 'parameter load'], fields: [
    mxmChoiceField('param_buffer', '[0]', 1, '选择装载参数写入的 Bank（scale / zero）', [{ value: '0', label: '参数 Bank 0' }, { value: '1', label: '参数 Bank 1' }], rtl('rtl/mxm/lpu_mxm_weight_dequant_pipe.sv', 127, 'param_scale_q / param_zero_q', '以 param_write_buffer_i 索引参数 Bank 写入 scale 与 zero')),
  ], evidence: [mxmPkg, mxmMacro] },
  { id: 'mxm-backend', fu: 'MXM', name: 'BACKEND', kind: 'Backend queue payload', width: '3 + ceil(log2(ACCUMULATOR_DEPTH)) bit；默认 13 bit', opcode: 'DIRECT_OUT=0 / STORE=1 / ACC_STORE=2 / ACC_OUT=3', status: 'PARTIAL', version: 'CURRENT · local workspace', summary: '选择累加器地址、存储/输出操作和输出格式。输出格式为 FP32 或 BF16，不是 FP16。', path: ['MXM BACKEND queue', 'backend decode', 'accumulator / output'], fields: [
    mxmChoiceField('out_bf16', '[12]', 1, '输出格式位；仅 DIRECT_OUT / ACC_OUT 可置 1，STORE / ACC_STORE 必须为 0', [{ value: '0', label: '输出 FP32' }, { value: '1', label: '输出 BF16' }], rtl('rtl/mxm/lpu_mxm_backend_isa_pkg.sv', 20, 'backend_fields_legal', 'BF16 只允许输出类 opcode；输出流水线按 bf16_i 转换')),
    mxmChoiceField('address', '[11:2]', 10, '默认深度 1024 的累加器地址；最低位选择 Bank', [{ value: 'address[0]=0', label: '累加器 Bank 0' }, { value: 'address[0]=1', label: '累加器 Bank 1' }], rtl('rtl/mxm/lpu_mxm_backend_column.sv', 85, 'g_bank', '地址最低位选择 Bank；其余位作为 Bank 行地址')),
    mxmChoiceField('opcode', '[1:0]', 2, 'Backend 操作码', [{ value: '0', label: 'DIRECT_OUT：当前结果直接输出' }, { value: '1', label: 'STORE：当前结果写入 Bank' }, { value: '2', label: 'ACC_STORE：与 Bank 数据相加后写回' }, { value: '3', label: 'ACC_OUT：与 Bank 数据相加后输出' }], rtl('rtl/mxm/lpu_mxm_backend_isa_pkg.sv', 4, 'DIRECT_OUT / STORE / ACC_STORE / ACC_OUT', '2-bit Backend opcode 枚举')),
  ], evidence: [rtl('rtl/mxm/lpu_mxm_backend_isa_pkg.sv', 3, 'lpu_mxm_backend_isa_pkg', 'Backend 编码和合法性'), mxmPkg], caution: '图中位号只对应默认 ACCUMULATOR_DEPTH=1024；参数改变后 address/out_bf16 位号随之改变。' },
  { id: 'vxm-sequential', fu: 'VXM', name: 'SEQUENTIAL 96', kind: 'Program queue word', width: '96 bit', opcode: '[1:0] envelope · 00 compact / 01 NOP', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: 'Target 4 向 Q0–Q7 各自的 96-bit iMEM 顺序写入；PRIME 后译码、按绝对周期分派完整 FP16 链。', path: ['Central Direct', '8 local 96-bit iMEMs', 'Word FIFO 4', 'Context FIFO 4', 'FU Config FIFO 3', '32-bit Repeat Controller', 'Config / Execute waves'], fields: [vxmField('envelope', '[1:0]', 2, '00=紧凑指令；01=NOP 时间推进'), vxmField('control', '[55:2]', 54, '紧凑控制字段；repeat_count 位于 compact[50:19]，保留完整 32 bit'), vxmField('immediate_fp32', '[87:56]', 32, 'FP32 Immediate 数值转换为 FP16 FTZ'), vxmField('reserved', '[95:88]', 8, '必须为 0')], evidence: [rtl('rtl/vxm/lpu_vxm_sequential_decoder.sv', 1, 'lpu_vxm_sequential_decoder', '96-bit word envelope、NOP 和 compact 映射'), rtl('rtl/vxm/lpu_vxm_subsystem.sv', 81, 'gen_queue', '八个顺序 iMEM Frontend 接入正式 Program 路径')], caution: '仅完整链 FP16 Compute/Stream/Cast 路径通过系统验证；BF16/FP32 Stream、反向、部分配置及 QCTL 尚未接入此能力。' },
  { id: 'vxm-q0', fu: 'VXM', name: 'Q0', kind: 'Local queue word', width: '6 bit', opcode: '[2:0]；0–5 基础运算，6/7 依 stage 限制', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: '链首或中间 stage 的局部运算；输入来源由链位置解释。', path: ['VXM sequential Q0', 'local decoder', 'resident controller', 'Config / Execute waves'], fields: [vxmField('rhs', '[5]', 1, '右操作数来源位，链首与中间 stage 解释不同'), vxmField('lhs', '[4:3]', 2, '左操作数来源码'), vxmField('opcode', '[2:0]', 3, '局部运算码')], evidence: [vxmPkg, vxmDecode], caution: '正式 Program 只验证完整链 FP16 路径；其余编码须按能力边界核查。' },
  { id: 'vxm-odd', fu: 'VXM', name: 'Q1 / Q5', kind: 'Local queue word', width: '5 bit', opcode: '[2:0]', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: '奇数局部队列格式；正式 Program 仅验证完整链 FP16 子集。', path: ['VXM sequential queue', 'local decoder', 'resident controller'], fields: [vxmField('rhs', '[4:3]', 2, '右操作数来源码'), vxmField('opcode', '[2:0]', 3, '局部运算码')], evidence: [vxmPkg, vxmDecode] },
  { id: 'vxm-even', fu: 'VXM', name: 'Q2 / Q4 / Q6', kind: 'Local queue word', width: '7 bit', opcode: '[2:0]', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: '可作为链首的局部 stage；正式 Program 仅验证完整链 FP16 子集。', path: ['VXM sequential queue', 'local decoder', 'resident controller'], fields: [vxmField('rhs', '[6:5]', 2, '右操作数来源码'), vxmField('lhs', '[4:3]', 2, '左操作数来源码；中间 stage 必须为 0'), vxmField('opcode', '[2:0]', 3, '局部运算码')], evidence: [vxmPkg, vxmDecode] },
  { id: 'vxm-log', fu: 'VXM', name: 'Q3 / Q7', kind: 'Local queue word', width: '6 bit', opcode: '[2:0] + bit[5] LOG 扩展', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: '奇数 stage 的 LOG 扩展码；正式 Program 仅验证完整链 FP16 子集。', path: ['VXM sequential queue', 'local decoder', 'resident controller'], fields: [vxmField('LOG extension', '[5]', 1, '仅特定 6-bit LOG 编码合法'), vxmField('rhs', '[4:3]', 2, '右操作数来源码'), vxmField('opcode', '[2:0]', 3, '局部运算码')], evidence: [vxmPkg, vxmDecode] },
  { id: 'vxm-global', fu: 'VXM', name: 'GLOBAL CONFIG', kind: 'Shared complete-chain configuration', width: '15 bit', opcode: '配置字；非局部 ALU opcode', status: 'PARTIAL', version: 'CURRENT · integrated RTL', summary: '完整链 Bundle 中共享的 15-bit 配置；正式 Program 路径只验证左到右 FP16 子集。', path: ['VXM sequential queues', 'complete-chain bundle', 'resident controller', '343-bit Config wave', 'four Tile rows'], fields: [
    vxmField('flow_direction', '[14]', 1, '数据流方向'), vxmField('chain_length', '[13:12]', 2, '链长度编码'), vxmField('active_width', '[11:10]', 2, '有效宽度编码'), vxmField('compute_dtype', '[9:8]', 2, '计算数据类型'), vxmField('lhs_read_bits', '[7:6]', 2, '左操作数读取宽度编码'), vxmField('lhs_dtype', '[5:4]', 2, '左操作数数据类型'), vxmField('rhs_read_bits', '[3:2]', 2, '右操作数读取宽度编码'), vxmField('rhs_dtype', '[1:0]', 2, '右操作数数据类型'),
  ].map((field) => ({ ...field, evidence: [rtl('rtl/core/lpu_pkg.sv', 81, 'vxm_global_config_t', '15-bit packed struct；声明顺序决定字段位置'), rtl('rtl/vxm/lpu_vxm_subsystem.sv', 198, 'u_instruction_controller', '完整链配置与 Execute 由常驻控制器分开发射')] })), evidence: [rtl('rtl/core/lpu_pkg.sv', 43, 'VXM_GLOBAL_CONFIG_WIDTH', '全局配置字宽 15 bit'), rtl('rtl/vxm/lpu_vxm_subsystem.sv', 198, 'u_instruction_controller', '正式 Program 配置接入')], caution: '此 15-bit 字段不是第九条 Program 队列；方向等能力仍受正式端点限制。' },
  ...(['T', 'P'] as const).map((name) => ({ id: `sxm-native-${name.toLowerCase()}`, fu: 'SXM' as const, name: `NATIVE ${name}`, kind: `Program Target ${name === 'T' ? 5 : 6} · private iMEM`, width: '96-bit instruction', opcode: `Target Kind ${name === 'T' ? 5 : 6} · local index 0`, status: 'PARTIAL' as IsaStatus, version: 'CURRENT · native RTL', summary: `R6 向每个半区的 ${name} iMEM 装载 96-bit 字，解码后按绝对周期发射至顶层执行接口。`, path: [`Program Target ${name === 'T' ? 5 : 6}`, 'R6 tail Relay', `${name} local iMEM`, 'Decoder / Context FIFO / Scheduler', 'Top-level T/P issue boundary'], fields: [
    sxmField('shift', 'operand[14:13]', 2, '位移选择', 26),
    sxmField('planes_minus_one', 'operand[12]', 1, '平面数量减一', 26),
    sxmField('dst', 'operand[11:6]', 6, '目标 Stream ID', 26),
    sxmField('src', 'operand[5:0]', 6, '源 Stream ID', 26),
  ], evidence: [sxmNative, rtl('rtl/icu/icu_sxm/lpu_sxm_tp_program_frontend.sv', 73, 'gen_tp[0:1]', '每半区两个独立 96-bit Frontend')], caution: 'VCS 验证的是顶层指令发射，不包含 T/P 数值执行器、SRF 注入或逐周期数值对齐。' })),
  { id: 'sxm-local-transpose', fu: 'SXM', name: 'LOCAL TRANSPOSE', kind: 'CModel typed stream operation', width: 'typed API · 1 or 2 byte planes', opcode: 'LocalTransposeToStream', status: 'NOT_INTEGRATED', version: 'CURRENT · CModel subsystem', summary: 'T Queue 逐行采集 8×8 block、逐列输出 Brcᵀ；block 在全矩阵中的位置不变。', path: ['Source / MXM Output', 'SXM T · LocalTranspose', 'MEM Scratch Write', 'MEM DiagonalRead'], fields: [], evidence: [sxmCmodel, cmodel('include/ftlpu/sxm/slice.hpp', 153, 'SxmSlice::local_jobs_', '逐 SL 输入行和输出列'), cmodel('tests/subsystem/sxm/mem_vector_rotate_test.cpp', 99, 'run', '完整矩阵转置子系统测试')], caution: 'CMODEL 数据路径已有子系统测试；正式 RTL T/P 顶层当前只发射指令，数值执行器未集成。' },
  { id: 'sxm-vector-rotate', fu: 'SXM', name: 'VECTOR ROTATE', kind: 'CModel typed stream operation', width: 'typed API · 1 or 2 byte planes', opcode: 'VectorRotate', status: 'NOT_INTEGRATED', version: 'CURRENT · CModel subsystem', summary: 'P Queue 以 shift=(4−h) mod 4 交换完整 8-lane Superlane 向量；MEM 负责对角线读写地址。', path: ['MEM DiagonalRead', 'SXM P · VectorRotate', 'MEM DiagonalWrite', 'Result Matrix'], fields: [], evidence: [sxmCmodel, cmodel('include/ftlpu/sxm/slice.hpp', 173, 'SxmSlice::rotate_jobs_', 'dest d 取得 src (d−shift) mod S'), cmodel('tests/subsystem/sxm/mem_vector_rotate_test.cpp', 104, 'run', '四条对角线重复发射与逐字节结果检查')], caution: '移动的是整条向量，不是 lane 内移位；正式 RTL 数值执行器未集成。' },
  { id: 'sxm-transpose', fu: 'SXM', name: 'FIFO TRANSPOSE', kind: 'CModel complete-block default', width: 'CModel typed API', opcode: 'Transpose', status: 'NOT_INTEGRATED', version: 'CURRENT · CModel FIFO path', summary: '整块 FIFO Transpose 仍是 CModel 文档的默认通路；MEM 中转是另一个可选完整转置流程。', path: ['Source stream', 'SXM FIFO Transpose', 'Output stream'], fields: [], evidence: [sxmCmodel, cmodel('docs/sxm_instruction_status.md', 3, 'FIFO Transpose', '默认路径与 MEM 中转路径的并存边界')], caution: '这里不表示正式 RTL T/P 数值执行器已集成。' },
  ...(['ShiftSelect', 'Distribute', 'Permute'] as const).map((name) => ({ id: `sxm-${name.toLowerCase()}`, fu: 'SXM' as const, name, kind: 'Reserved legacy enum', width: '历史枚举值', opcode: '旧序列化值保留；不可按当前数值路径使用', status: 'NOT_IMPLEMENTED' as IsaStatus, version: 'LEGACY · retired modes', summary: `${name} 是保留的旧模式，不是当前 MEM 中转转置的执行步骤。`, path: ['Legacy serialized IR only'], fields: [], evidence: [sxmCmodel], caution: '当前可执行的 CModel 流操作见 LocalTranspose 和 VectorRotate；不得把任意映射 Permute 当作现用主路径。' })),
]

export const isaVersions = [
  { repo: 'VMODEL' as const, root: 'FTLPU-VMODEL-DEV local snapshot', branch: 'main', head: '2cbaa104090c6df099894559794c0f981d4aafda', state: '当前本地权威工作区；有未提交修改，文件内容可能新于 HEAD' },
  { repo: 'CMODEL' as const, root: 'FTLPU-CMODEL local snapshot', branch: '无 .git', head: '本地目录无法提供 SHA', state: '当前 CModel 权威目录；仅能标记 local snapshot' },
  { repo: 'SOFTWARE' as const, root: 'FTLPU-SOFTWARE local snapshot', branch: '无 .git', head: '本地目录无法提供 SHA', state: '本地源码目录；默认 CMake 依赖相邻 CModel，不能当成 clock 构建已验证' },
]
