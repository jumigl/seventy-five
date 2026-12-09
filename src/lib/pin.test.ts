import { describe, expect, it } from 'vitest'
import { checkPin, isPin, makePin } from './pin'

describe('photo PIN', () => {
  it('stores only a salted hash and checks it', async () => {
    const rec = await makePin('0427')
    expect(JSON.stringify(rec)).not.toContain('0427')
    expect(await checkPin('0427', rec)).toBe(true)
    expect(await checkPin('0428', rec)).toBe(false)
    expect((await makePin('0427')).hash).not.toBe(rec.hash) // different salt each time
  })

  it('accepts exactly four digits', () => {
    expect(isPin('0000')).toBe(true)
    expect(isPin('123')).toBe(false)
    expect(isPin('12a4')).toBe(false)
  })
})
