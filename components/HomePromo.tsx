import { useTranslations } from "next-intl";
import { Box, HStack } from "@chakra-ui/react";
import { ColorModeButton, Heading } from "../ui";
import SettingsLink from "./SettingsLink";

// TODO display some logo image
export default function HomePromo() {
  const t = useTranslations("home");
  const ts = useTranslations("settings");
  return (
    <HStack w="full" justifyContent="center">
      <Heading as="h1" size="lg" textAlign="center">
        {t("title")}
      </Heading>
      <Box>
        <ColorModeButton aria-label={ts("toggle_theme")} />
        <SettingsLink />
      </Box>
    </HStack>
  );
}
