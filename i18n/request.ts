import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { auth } from "@/lib/auth";
import { LOCALE_COOKIE, toLocale } from "./routing";

async function preferredLocale() {
  const session = await auth();
  return (
    session?.user?.locale ?? (await cookies()).get(LOCALE_COOKIE)?.value ?? null
  );
}

export default getRequestConfig(async ({ locale: explicit }) => {
  const locale = toLocale(explicit ?? (await preferredLocale()));
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  };
});
