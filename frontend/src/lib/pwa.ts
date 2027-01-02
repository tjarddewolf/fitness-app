/** Register offline support as a progressive enhancement in production only. */
export function registerServiceWorker(): void {
  if (!('serviceWorker' in navigator)) return
  const register = () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {
      // The online app remains usable if offline registration is unavailable.
    })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
}
