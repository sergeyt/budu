import { type Context, GrammyError } from "grammy";

/** Edit a menu message; a repeated tap leaves it as it is. */
export async function editMenu(
  ctx: Context,
  ...args: Parameters<Context["editMessageText"]>
): Promise<void> {
  try {
    await ctx.editMessageText(...args);
  } catch (err) {
    if (
      !(err instanceof GrammyError &&
        err.description.includes("message is not modified"))
    ) {
      throw err;
    }
  }
}
