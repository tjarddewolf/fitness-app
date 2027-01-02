/** Register offline support as a progressive enhancement in production only. */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  const register = () => {
    const serviceWorkerUrl = `${import.meta.env.BASE_URL}sw.js`
    void navigator.serviceWorker.register(serviceWorkerUrl).catch(() => {
      // The online app remains usable if offline registration is unavailable.
    })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
