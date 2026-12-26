import { IconButton } from "@chakra-ui/react";
import { useTranslations } from "next-intl";
import { LuSettings } from "react-icons/lu";

export default function SettingsLink() {
  const t = useTranslations("settings");
  return (
    <IconButton asChild variant="ghost" size="sm" aria-label={t("title")}>
      <a href="/settings" data-testid="settings-link">
        <LuSettings />
      </a>
    </IconButton>
  );
}
