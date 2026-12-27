"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";

/**
 * Warns before leaving the page with unsaved changes. Returns a check to run
 * before closing the form itself: false means the user wants to stay.
 */
export function useUnsavedChanges(dirty: boolean): () => boolean {
  const t = useTranslations("common");

  useEffect(() => {
    if (!dirty) {
      return;
    }
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  return () => !dirty || confirm(t("discard_changes"));
}
