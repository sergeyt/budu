import type { TgMessages } from "@/components/TgEventPage";
import en from "@/messages/en.json";
import ru from "@/messages/ru.json";

const pick = ({
  common,
  mini_app,
  register,
  errors,
  participants,
}: typeof en) => ({
  common,
  mini_app,
  register,
  errors,
  participants,
});

/** Both languages, since the server cannot see the Telegram language. */
export const tgMessages: TgMessages = { en: pick(en), ru: pick(ru) };
