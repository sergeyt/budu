import { ChannelType } from "@/types/model";
import { log } from "@/lib/log";
import { getEffectiveChannelsForEvent } from "./effectiveChannels";
import { sendMessage as sendMaxMessage } from "./transports/max";
import { sendTelegramMessage } from "./transports/telegram";

/** Post a message to every channel of the event; one failure skips only it. */
export async function sendToEventChannels(eventId: string, text: string) {
  for (const channel of await getEffectiveChannelsForEvent(eventId)) {
    try {
      switch (channel.type) {
        case ChannelType.TELEGRAM:
          await sendTelegramMessage({
            chatId: channel.target,
            parseMode: "MarkdownV2",
            text,
          });
          break;
        case ChannelType.MAX:
          await sendMaxMessage(channel.target, text);
          break;
      }
    } catch (err) {
      log.error("channel message failed", err, {
        event_id: eventId,
        channelType: channel.type,
      });
    }
  }
}
