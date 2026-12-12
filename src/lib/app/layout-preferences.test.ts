import { describe, expect, it } from 'vitest'
import {
  LAYOUT_ALGORITHM_STORAGE_KEY,
  LAYOUT_DIRECTION_STORAGE_KEY,
  readStoredLayoutAlgorithm,
  readStoredLayoutDirection,
  writeStoredLayoutAlgorithm,
  writeStoredLayoutDirection,
  type StorageLike,
} from './layout-preferences'

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const store = new Map(Object.entries(initial))
  return {
    getItem: (key) => store.get(key) ?? null,
    setItem: (key, value) => {
      store.set(key, value)
    },
  }
}

describe('layout preferences', () => {
  it('round-trips valid layout directions and algorithms', () => {
    const storage = createMemoryStorage()

    writeStoredLayoutDirection('RIGHT', storage)
    writeStoredLayoutAlgorithm('stress', storage)

    expect(storage.getItem(LAYOUT_DIRECTION_STORAGE_KEY)).toBe('RIGHT')
    expect(storage.getItem(LAYOUT_ALGORITHM_STORAGE_KEY)).toBe('stress')
    expect(readStoredLayoutDirection(storage)).toBe('RIGHT')
    expect(readStoredLayoutAlgorithm(storage)).toBe('stress')
  })

  it('returns undefined for missing or invalid stored values', () => {
    const empty = createMemoryStorage()
    expect(readStoredLayoutDirection(empty)).toBeUndefined()
    expect(readStoredLayoutAlgorithm(empty)).toBeUndefined()

    const invalid = createMemoryStorage({
      [LAYOUT_DIRECTION_STORAGE_KEY]: 'DIAGONAL',
      [LAYOUT_ALGORITHM_STORAGE_KEY]: 'unknown',
    })
    expect(readStoredLayoutDirection(invalid)).toBeUndefined()
    expect(readStoredLayoutAlgorithm(invalid)).toBeUndefined()
  })

  it('handles storage errors and unavailable storage gracefully', () => {
    const failingStorage: StorageLike = {
      getItem: () => {
        throw new Error('SecurityError')
      },
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    }

    expect(() => writeStoredLayoutDirection('UP', failingStorage)).not.toThrow()
    expect(() => writeStoredLayoutAlgorithm('mrtree', failingStorage)).not.toThrow()
    expect(readStoredLayoutDirection(failingStorage)).toBeUndefined()
    expect(readStoredLayoutAlgorithm(failingStorage)).toBeUndefined()
    expect(readStoredLayoutDirection()).toBeUndefined()
    expect(readStoredLayoutAlgorithm()).toBeUndefined()
  })
})
