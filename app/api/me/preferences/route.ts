import { NextResponse } from "next/server";
import { LOCALE_COOKIE } from "@/i18n/routing";
import { auth } from "@/lib/auth";
import { errorMiddleware, errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";
import { UpdatePreferences } from "@/lib/validation";

const YEAR_SEC = 365 * 24 * 60 * 60;

/** Works signed out too: the cookie then holds the choice on its own. */
export const PATCH = errorMiddleware(async (req) => {
  const parsed = UpdatePreferences.safeParse(await req.json());
  if (!parsed.success) {
    throw errors.invalidPayload("preferences", parsed.error.flatten());
  }
  const { locale } = parsed.data;

  const session = await auth();
  if (session?.user?.id) {
    await prisma.user.update({
      where: { id: session.user.id },
      data: { locale },
    });
  }

  const response = NextResponse.json({ ok: true });
  response.cookies.set(LOCALE_COOKIE, locale, {
    path: "/",
    maxAge: YEAR_SEC,
    sameSite: "lax",
  });
  return response;
});
