import "./globals.css";
import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Inter } from "next/font/google";
import { Provider as UIProvider } from "../ui/provider";
import EmotionRegistry from "./EmotionRegistry";
import { NextAuthProvider } from "./providers";
import { Link, Toaster } from "@/ui/index";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  display: "swap",
  variable: "--font-main",
});

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  const t = await getTranslations("common");
  return (
    // The theme script sets the class and color scheme before React starts.
    <html
      lang={await getLocale()}
      className={inter.variable}
      suppressHydrationWarning
    >
      <body>
        <NextIntlClientProvider>
          <EmotionRegistry>
            <UIProvider>
              <NextAuthProvider>
                <Link
                  href="#main"
                  position="fixed"
                  top={2}
                  left={2}
                  zIndex="skipNav"
                  px={3}
                  py={2}
                  bg="bg.surface"
                  borderWidth="1px"
                  borderRadius="lg"
                  transform="translateY(-200%)"
                  _focusVisible={{ transform: "none" }}
                >
                  {t("skip_to_content")}
                </Link>
                <Toaster />
                {children}
              </NextAuthProvider>
            </UIProvider>
          </EmotionRegistry>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
