import TgEventPage from "@/components/TgEventPage";
import { tgMessages } from "@/lib/tgMessages";

type Params = { id: string };

export default async function Page({ params }: { params: Promise<Params> }) {
  const { id } = await params;
  return <TgEventPage eventId={id} messages={tgMessages} />;
}
