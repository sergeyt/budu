/**
 * Where to land after sign-in. Only an event id travels through the login
 * flow, never a URL, so it cannot be used to redirect players elsewhere.
 */
export function parseEventId(value: unknown): string | null {
  return typeof value === "string" && /^[\w-]{1,64}$/.test(value)
    ? value
    : null;
}

/** Home page URL; once signed in, it forwards to the event. */
export function signInReturnUrl(
  origin: string,
  opts: { event?: unknown; loginError?: string },
): URL {
  const url = new URL("/", origin);
  const event = parseEventId(opts.event);
  if (event) {
    url.searchParams.set("event", event);
  }
  if (opts.loginError) {
    url.searchParams.set("loginError", opts.loginError);
  }
  return url;
}
