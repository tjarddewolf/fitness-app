import { beforeEach, describe, expect, it } from 'vitest'
import { canAccessApp, getToken, isGuestMode, setGuestMode, storeToken } from './auth'

beforeEach(() => {
  localStorage.clear()
})

describe('auth storage', () => {
  it('stores and clears the token', () => {
    expect(getToken()).toBeNull()
    storeToken('abc123')
    expect(getToken()).toBe('abc123')
    expect(localStorage.getItem('fitboii_token')).toBe('abc123')
    storeToken(null)
    expect(getToken()).toBeNull()
  })

  it('tracks guest mode', () => {
    expect(isGuestMode()).toBe(false)
    setGuestMode(true)
    expect(isGuestMode()).toBe(true)
    setGuestMode(false)
    expect(isGuestMode()).toBe(false)
  })

  it('allows access with a token or guest mode, not otherwise', () => {
    expect(canAccessApp()).toBe(false)
    setGuestMode(true)
    expect(canAccessApp()).toBe(true)
    setGuestMode(false)
    storeToken('tok')
    expect(canAccessApp()).toBe(true)
  })
})
