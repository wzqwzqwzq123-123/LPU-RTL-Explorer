import test from 'node:test'
import assert from 'node:assert/strict'
import {
  diagonalBlocks, finalBlock, readOffset, resultAddress, rotateShift,
  rotateSource, scratchAddress, writeOffset,
} from '../src/lib/sxm-mem-transpose.ts'

test('all diagonal transfers implement the 4 by 4 block transpose exactly once', () => {
  const visited = new Set()
  for (let h = 0; h < 4; h += 1) {
    const transfers = diagonalBlocks(h)
    assert.equal(transfers.length, 4)
    for (const item of transfers) {
      assert.equal(item.scratchRow, readOffset(h, item.sourceSl))
      assert.equal(item.destinationSl, (item.sourceSl + rotateShift(h)) % 4)
      assert.equal(rotateSource(h, item.destinationSl), item.sourceSl)
      assert.equal(item.resultRow, writeOffset(h, item.destinationSl))
      assert.equal(item.resultRow, item.sourceSl)
      assert.equal(item.resultColumn, item.scratchRow)
      assert.equal(finalBlock(item.resultRow, item.resultColumn), `${item.sourceBlock}ᵀ`)
      visited.add(`${item.resultRow},${item.resultColumn}`)
    }
  }
  assert.equal(visited.size, 16)
})

test('h=1 reads offsets 3,0,1,2 then rotates entire vectors by three SLs', () => {
  const transfers = diagonalBlocks(1)
  assert.deepEqual(transfers.map((item) => item.scratchRow), [3, 0, 1, 2])
  assert.deepEqual(transfers.map((item) => item.destinationSl), [3, 0, 1, 2])
  assert.deepEqual(transfers.map((item) => item.sourceBlock), ['B30', 'B01', 'B12', 'B23'])
  assert.deepEqual(transfers.map((item) => scratchAddress(0, item.scratchRow)), [39, 36, 37, 38])
  assert.deepEqual(transfers.map((item) => resultAddress(0, item.resultRow)), [72, 73, 74, 75])
})
