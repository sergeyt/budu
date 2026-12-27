import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Center } from "@chakra-ui/react";
import { type User, UserRole } from "@/types/model";

// TODO can we fetch auth again here?
export function SuperAdminGate({
  user,
  children,
}: {
  user: User;
  children: ReactNode;
}) {
  const t = useTranslations("super_admin");
  const allowed = user.role === UserRole.SUPERADMIN;
  if (!allowed) {
    return <Center py={10}>{t("not_authorized")}</Center>;
  }
  return <>{children}</>;
}
