/** LPU32 teaching geometry used by subsystem.sxm.mem_vector_rotate. */
export const SXM_SUPERLANES = 4
export const SXM_BLOCK_LANES = 8

export const modulo = (value: number, size = SXM_SUPERLANES) => ((value % size) + size) % size
export const blockName = (row: number, column: number) => `B${row}${column}`
export const readOffset = (h: number, sourceSl: number) => modulo(sourceSl - h)
export const rotateShift = (h: number) => modulo(SXM_SUPERLANES - h)
export const rotateSource = (h: number, destinationSl: number) => modulo(destinationSl - rotateShift(h))
export const writeOffset = (h: number, destinationSl: number) => modulo(h + destinationSl)

export interface DiagonalBlock {
  h: number
  sourceSl: number
  scratchRow: number
  sourceBlock: string
  destinationSl: number
  resultRow: number
  resultColumn: number
}

/** Scratch coordinates are [row offset, physical SL]. Result coordinates are [row offset, physical SL]. */
export function diagonalBlocks(h: number): DiagonalBlock[] {
  return Array.from({ length: SXM_SUPERLANES }, (_, sourceSl) => {
    const scratchRow = readOffset(h, sourceSl)
    const destinationSl = modulo(sourceSl + rotateShift(h))
    return {
      h,
      sourceSl,
      scratchRow,
      sourceBlock: blockName(scratchRow, sourceSl),
      destinationSl,
      resultRow: writeOffset(h, destinationSl),
      resultColumn: destinationSl,
    }
  })
}

/** A complete transpose writes the local-transposed source B(column,row) into result(row,column). */
export const finalBlock = (resultRow: number, resultColumn: number) =>
  `${blockName(resultColumn, resultRow)}ᵀ`

/** The CModel subsystem test uses this example allocation, not a fixed hardware partition. */
export const SXM_TEST_ROWS = { source: 0, scratch: 36, result: 72 } as const
export const scratchAddress = (withinBlockColumn: number, blockRow: number) =>
  SXM_TEST_ROWS.scratch + withinBlockColumn * SXM_SUPERLANES + blockRow
export const resultAddress = (withinBlockColumn: number, blockRow: number) =>
  SXM_TEST_ROWS.result + withinBlockColumn * SXM_SUPERLANES + blockRow
