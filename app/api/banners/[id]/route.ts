import { NextResponse } from "next/server";
import { errorMiddleware, errors } from "@/lib/error";
import { prisma } from "@/lib/prisma";
import { openTelegramFile } from "@/lib/telegramFile";

type Params = { id?: string };

/** Stream a stored Telegram banner. URL banners are loaded by the browser. */
export const GET = errorMiddleware<Params>(async (_req, ctx) => {
  const { id } = await ctx.params;
  if (!id) {
    throw errors.missingParam("id");
  }
  const banner = await prisma.placeBanner.findUnique({ where: { id } });
  if (banner?.kind !== "TELEGRAM") {
    throw errors.notFound();
  }
  const file = await openTelegramFile(banner.value);
  return new NextResponse(file.body, {
    status: 200,
    headers: {
      "content-type": file.headers.get("content-type") ?? "image/jpeg",
      "cache-control": "public, max-age=3600",
    },
  });
});
