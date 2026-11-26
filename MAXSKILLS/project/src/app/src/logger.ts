/** Console-only error logging. Pass a short context tag, never user data (NFR-26, NFR-35). */
export function logError(err: unknown, context: string): void {
  const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
  console.error(`[gymlog] ${context}: ${msg}`);
}
