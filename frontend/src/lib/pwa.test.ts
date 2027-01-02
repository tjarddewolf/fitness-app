import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerServiceWorker } from './pwa'

const registerMock = vi.fn()

function installServiceWorker() {
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { register: registerMock },
  })
}

function readyState(value: Document['readyState']) {
  Object.defineProperty(document, 'readyState', { configurable: true, get: () => value })
}

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(document, 'readyState')
  registerMock.mockReset()
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('service-worker registration', () => {
  it('registers immediately when the page has loaded', () => {
    registerMock.mockResolvedValue(undefined)
    installServiceWorker()
    readyState('complete')

    registerServiceWorker()
    expect(registerMock).toHaveBeenCalledWith('/sw.js')
  })

  it('uses the Vite base path for a GitHub Pages project site', () => {
    vi.stubEnv('BASE_URL', '/fitness-app/')
    registerMock.mockResolvedValue(undefined)
    installServiceWorker()
    readyState('complete')

    registerServiceWorker()
    expect(registerMock).toHaveBeenCalledWith('/fitness-app/sw.js')
  })

  it('waits for load and registers only once', () => {
    registerMock.mockResolvedValue(undefined)
    installServiceWorker()
    readyState('loading')

    registerServiceWorker()
    expect(registerMock).not.toHaveBeenCalled()
    window.dispatchEvent(new Event('load'))
    window.dispatchEvent(new Event('load'))
    expect(registerMock).toHaveBeenCalledTimes(1)
  })

  it('keeps registration failures non-fatal', async () => {
    registerMock.mockRejectedValue(new Error('unsupported'))
    installServiceWorker()
    readyState('complete')

    expect(() => registerServiceWorker()).not.toThrow()
    await Promise.resolve()
  })
})
