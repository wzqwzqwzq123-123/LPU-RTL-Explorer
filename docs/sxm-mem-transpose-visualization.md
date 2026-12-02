# SXM MEM 中转矩阵转置教学图

入口是 Functional Block → SXM →「CMODEL · 完整矩阵转置」。本图使用 LPU32 子系统测试中的 32×32 示例：4×4 个 8×8 block，四个 Superlane。显示层级、六步切换、h=0…3、播放、单步和悬停追踪均由 `src/components/SxmMemTransposeExplorer.tsx` 实现；地址和 block 映射集中在 `src/lib/sxm-mem-transpose.ts`。

统一指令页中的 SXM 项同步区分现用 `LocalTranspose` / `VectorRotate`、默认整块 FIFO Transpose，以及只保留枚举值的旧 `ShiftSelect` / `Distribute` / `Permute`；正式 RTL T/P 发射接口仍与 CMODEL 数值执行分开说明。

## 数据与职责

`Source / MXM Output → SXM T: LocalTranspose → MEM: Scratch Write → MEM: DiagonalRead → SXM P: VectorRotate → MEM: DiagonalWrite → Result`。

- LocalTranspose 采集输入块的 8 行，再依次输出原块的 8 列。每个 `Brc` 成为原位置的 `Brcᵀ`，block 网格位置不变。
- Scratch 是 MEM 已有 SRAM 地址空间中的中转区域；其内容是尚未交换 block 位置的局部转置矩阵。
- DiagonalRead 和 DiagonalWrite 是 MEM 的地址及读写组织方式；跨 Superlane 交换由 SXM VectorRotate 完成。每条 8-lane 向量作为一个整体移动，lane 顺序不变。
- 测试用行基址为 Source=0、Scratch=36、Result=72，仅是子系统测试的地址分配示例，并非硬件固定分区。

## 四条对角线的映射

令 `S=4`，当前对角线为 `h`，源 Superlane 为 `c`，目标 Superlane 为 `d`：

```text
Scratch 读行偏移 = (c − h) mod 4
SXM shift       = (4 − h) mod 4
d               = (c + shift) mod 4
dest d          ← src (d − shift) mod 4
Result 写行偏移  = (h + d) mod 4 = c
Result[c,d]     = Source[d,c]ᵀ
```

例如 `h=1`：SL0…SL3 分别读行偏移 `3,0,1,2`，读到 `B30ᵀ,B01ᵀ,B12ᵀ,B23ᵀ`；`shift=3` 后分别前往目标 SL `3,0,1,2`，写入 Result 的对应行。四条对角线合起来恰好覆盖 16 个结果块一次。

## 证据与边界

- `FTLPU-CMODEL-main/include/ftlpu/sxm/instruction.hpp`：LocalTranspose / VectorRotate 指令定义。
- `FTLPU-CMODEL-main/include/ftlpu/sxm/slice.hpp`：逐行采集、逐列输出、按 Superlane 旋转。
- `FTLPU-CMODEL-main/include/ftlpu/mem/mem_array.hpp`：对角线读写地址的相位与递增。
- `FTLPU-CMODEL-main/tests/subsystem/sxm/mem_vector_rotate_test.cpp`：Source / Scratch / Result 的字节值、地址和周期检查，含 East MXM 输入及 West MEM 输入案例。
- `FTLPU-CMODEL-main/docs/sxm_instruction_status.md`：整块 FIFO Transpose 仍是默认通路；MEM 中转是可选程序流程。本图选取后者用于完整矩阵转置教学，不表示 RTL T/P 数值执行器已经集成。

本地校验：`pnpm test` 包含四条对角线的唯一写入和 h=1 地址/旋转方向检查；`pnpm build` 验证 TypeScript 与生产构建。

页面播放帧用于解释数据变化和映射顺序，不作为 CMODEL 的逐周期波形或 RTL 时序证明。
