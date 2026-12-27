import { describe, expect, it } from "vitest";
import { linkTelegramAccount } from "@/lib/bot/users";
import { createUserLinkCode } from "@/lib/telegramLinkCode";
import { prisma } from "../helpers/db";
import { makeResource, makeUser } from "../helpers/factories";

const at = (time: string) => new Date(`2027-01-10T${time}:00Z`);

function book(resourceId: string, from: string, to: string, userId?: string) {
  return prisma.booking.create({
    data: {
      resource_id: resourceId,
      start_at: at(from),
      end_at: at(to),
      user_id: userId,
    },
  });
}

describe("booking model", () => {
  it("keeps one of many simultaneous bookings of a slot", async () => {
    const { id } = await makeResource();
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, () => book(id, "10:00", "11:00")),
    );
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await prisma.booking.count()).toBe(1);
  });

  it("rejects an overlap that starts at another time", async () => {
    const { id } = await makeResource();
    await book(id, "10:00", "11:30");
    await expect(book(id, "11:00", "12:00")).rejects.toThrow(
      "bookings_no_overlap",
    );
  });

  it("allows back-to-back bookings and other resources", async () => {
    const table = await makeResource();
    const other = await makeResource({ place_id: table.place_id });
    await book(table.id, "10:00", "11:00");
    await book(table.id, "11:00", "12:00");
    await book(other.id, "10:00", "11:00");
    expect(await prisma.booking.count()).toBe(3);
  });

  it("frees the slot when a booking is cancelled", async () => {
    const { id } = await makeResource();
    const first = await book(id, "10:00", "11:00");
    await prisma.booking.update({
      where: { id: first.id },
      data: { status: "CANCELLED", cancelled_at: new Date() },
    });
    await book(id, "10:00", "11:00");
    expect(await prisma.booking.count()).toBe(2);
  });

  it("rejects a booking that ends when it starts", async () => {
    const { id } = await makeResource();
    await expect(book(id, "10:00", "10:00")).rejects.toThrow(
      "bookings_time_order",
    );
  });

  it("moves bookings to the web account when Telegram is linked", async () => {
    const { id } = await makeResource();
    const web = await makeUser();
    const telegram = await prisma.user.create({
      data: { telegram_user_id: BigInt(777), telegram_first_name: "Nino" },
    });
    const booking = await prisma.booking.create({
      data: {
        resource_id: id,
        start_at: at("10:00"),
        end_at: at("11:00"),
        user_id: telegram.id,
        created_by_id: telegram.id,
      },
    });

    await linkTelegramAccount({
      code: createUserLinkCode(web.id),
      telegram_user_id: 777,
    });

    expect(
      await prisma.booking.findUnique({ where: { id: booking.id } }),
    ).toMatchObject({ user_id: web.id, created_by_id: web.id });
  });
});
