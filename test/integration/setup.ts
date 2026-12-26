import { afterAll, afterEach, beforeEach, vi } from "vitest";
import { prisma } from "@/lib/prisma";
import { truncateAll } from "../helpers/db";
import { flushAfter } from "./helpers/after";

vi.mock("next/server", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/server")>()),
  after: (await import("./helpers/after")).after,
}));

beforeEach(async () => {
  await truncateAll();
});

afterEach(flushAfter);

afterAll(async () => {
  await prisma.$disconnect();
});
