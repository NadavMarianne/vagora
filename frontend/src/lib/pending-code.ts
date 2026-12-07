// Codes that arrive in a link (decision 0032), like https://…/join/K7Q4M2XP.
// Someone who is already set up goes straight to the code (app/join/[code].tsx). Someone who
// isn't yet (logged out, or still making a profile) gets to it once they are.
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { useEffect } from "react";

let pending: string | null = null;

/** The code in a link, if it's a code's link. */
export function codeIn(url: string | null): string | null {
  const found = url && /\/join\/([A-Za-z0-9-]{4,12})/.exec(url);
  return found ? found[1] : null;
}

/** Keeps a link's code while the person isn't set up, and opens it once they are. */
export function usePendingCode(ready: boolean) {
  const url = Linking.useLinkingURL();
  useEffect(() => {
    const code = codeIn(url);
    if (code && !ready) pending = code;
  }, [url, ready]);
  useEffect(() => {
    if (!ready || !pending) return;
    const c = pending;
    pending = null;
    router.push({ pathname: "/code", params: { c } });
  }, [ready]);
}
