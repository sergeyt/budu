const API_BASE = "https://api.telegram.org";

type ParseMode = "MarkdownV2" | "Markdown" | "HTML";

type SendMessageOptions = {
  chatId: string | number;
  text: string;
  parseMode?: ParseMode;
  disableWebPagePreview?: boolean;
  replyToMessageId?: number;
  inlineKeyboard?: Array<
    Array<{
      text: string;
      url?: string;
      callback_data?: string;
      web_app?: { url: string };
    }>
  >;
};

type ApiResponse<T> =
  | { ok: true; result: T }
  | {
      ok: false;
      error_code?: number;
      description?: string;
      parameters?: { retry_after?: number };
    };

/** Keeps Telegram's own field names so callers can treat it like GrammyError. */
export class TelegramApiError extends Error {
  readonly error_code?: number;
  readonly description?: string;
  readonly parameters?: { retry_after?: number };

  constructor(
    method: string,
    res: Extract<ApiResponse<unknown>, { ok: false }>,
  ) {
    super(`Telegram API error on ${method}: ${JSON.stringify(res)}`);
    this.name = "TelegramApiError";
    this.error_code = res.error_code;
    this.description = res.description;
    this.parameters = res.parameters;
  }
}

function getBotToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN is not set; configure it to enable Telegram notifications.",
    );
  }
  return token;
}

export function isTelegramConfigured() {
  return !!process.env.TELEGRAM_BOT_TOKEN;
}

async function request<T>(method: string, body: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}/bot${getBotToken()}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as ApiResponse<T>;
  if (!json.ok) {
    throw new TelegramApiError(method, json);
  }
  return json.result;
}

function escapeText(text: string, parseMode: ParseMode) {
  if (parseMode === "MarkdownV2" || parseMode === "Markdown") {
    return text.replace(/([_*[\]()~`>#+\-=|{}.!])/g, "\\$1");
  }
  return text;
}

export async function sendTelegramMessage(opts: SendMessageOptions) {
  const {
    chatId,
    text: inputText,
    parseMode = "MarkdownV2",
    disableWebPagePreview,
    replyToMessageId,
    inlineKeyboard,
  } = opts;

  if (!chatId) {
    throw new Error(
      "No chatId provided and TELEGRAM_DEFAULT_CHAT_ID is not set. Either pass opts.chatId or capture/store a chat id.",
    );
  }

  const text = escapeText(inputText, parseMode);

  return request("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: parseMode,
    disable_web_page_preview: disableWebPagePreview,
    reply_to_message_id: replyToMessageId,
    reply_markup: inlineKeyboard
      ? { inline_keyboard: inlineKeyboard }
      : undefined,
  });
}

export async function editTelegramMessage(opts: {
  chatId: string;
  messageId: number;
  html: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return request("editMessageText", {
    chat_id: opts.chatId,
    message_id: opts.messageId,
    text: opts.html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: opts.replyMarkup,
  });
}

export async function sendTelegramHtml(opts: {
  chatId: string;
  html: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return request<{ message_id: number }>("sendMessage", {
    chat_id: opts.chatId,
    text: opts.html,
    parse_mode: "HTML",
    link_preview_options: { is_disabled: true },
    reply_markup: opts.replyMarkup,
  });
}

export async function sendTelegramPhoto(opts: {
  chatId: string;
  photo: string;
  caption: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return request<{ message_id: number }>("sendPhoto", {
    chat_id: opts.chatId,
    photo: opts.photo,
    caption: opts.caption,
    parse_mode: "HTML",
    reply_markup: opts.replyMarkup,
  });
}

export async function editTelegramCaption(opts: {
  chatId: string;
  messageId: number;
  caption: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return request("editMessageCaption", {
    chat_id: opts.chatId,
    message_id: opts.messageId,
    caption: opts.caption,
    parse_mode: "HTML",
    reply_markup: opts.replyMarkup,
  });
}

export async function editTelegramPhoto(opts: {
  chatId: string;
  messageId: number;
  photo: string;
  caption: string;
  replyMarkup?: Record<string, unknown>;
}) {
  return request("editMessageMedia", {
    chat_id: opts.chatId,
    message_id: opts.messageId,
    media: {
      type: "photo",
      media: opts.photo,
      caption: opts.caption,
      parse_mode: "HTML",
    },
    reply_markup: opts.replyMarkup,
  });
}

export async function deleteTelegramMessage(opts: {
  chatId: string;
  messageId: number;
}) {
  return request("deleteMessage", {
    chat_id: opts.chatId,
    message_id: opts.messageId,
  });
}
