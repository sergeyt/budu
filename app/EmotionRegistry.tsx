"use client";

import { type ReactNode, useState } from "react";
import { useServerInsertedHTML } from "next/navigation";
import createCache from "@emotion/cache";
import { CacheProvider } from "@emotion/react";

/**
 * Sends Emotion's styles through Next instead of between page elements, where
 * React doesn't expect them when it takes over the server's HTML (error #418).
 */
export default function EmotionRegistry({ children }: { children: ReactNode }) {
  const [{ cache, flush }] = useState(() => {
    const cache = createCache({ key: "css" });
    cache.compat = true;
    const insert = cache.insert;
    let pending: { name: string; isGlobal: boolean }[] = [];
    cache.insert = (...args) => {
      const [selector, serialized] = args;
      if (cache.inserted[serialized.name] === undefined) {
        pending.push({ name: serialized.name, isGlobal: !selector });
      }
      return insert(...args);
    };
    const flush = () => {
      const styles = pending;
      pending = [];
      return styles;
    };
    return { cache, flush };
  });

  useServerInsertedHTML(() =>
    flush().map(({ name, isGlobal }) => {
      const css = cache.inserted[name];
      return typeof css === "string" ? (
        <style
          key={name}
          data-emotion={`${cache.key}${isGlobal ? "-global" : ""} ${name}`}
          // biome-ignore lint/security/noDangerouslySetInnerHtml: our own CSS
          dangerouslySetInnerHTML={{ __html: css }}
        />
      ) : null;
    }),
  );

  return <CacheProvider value={cache}>{children}</CacheProvider>;
}
