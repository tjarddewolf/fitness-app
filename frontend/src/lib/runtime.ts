/**
 * Production artifacts are the fully static Option A build. Development keeps
 * the hybrid backend mode so the existing API and auth flows remain testable.
 */
export const STATIC_MODE = import.meta.env.PROD
