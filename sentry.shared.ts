import type * as Sentry from "@sentry/nextjs";

type InitOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;

/** Sentry collects all of this by default; keep players' data out of it. */
export const dataCollection: InitOptions["dataCollection"] = {
  cookies: false,
  httpBodies: [],
  databaseQueryData: false,
  stackFrameVariables: false,
};
