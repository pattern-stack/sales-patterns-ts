/**
 * Global mount point for the correlation trace drawer.
 *
 * A1 ships this file as a null-returning stub so routing + app shell are
 * complete without depending on A3. A3 will replace the body with the real
 * drawer organism (driven by the `?corr=<uuid>` URL param). A3 MUST NOT
 * change the file path, default export name, or rename the component —
 * `routes.tsx` imports this identifier and mounts it alongside every page.
 */
export function CorrelationTraceDrawerMount(): null {
  return null;
}
