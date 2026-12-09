// A code's link opened the app (decision 0032). This page is open in every state: someone set up
// goes to the code, where it's checked and they tap to use it. Anyone else goes to log in (or to
// finish setting up), and the code waits until they're done (lib/pending-code.ts).
import { type Href, Redirect, useLocalSearchParams } from "expo-router";

import { savePendingCode } from "@/lib/pending-code";
import { useSession } from "@/lib/session";

const NOT_READY: Record<string, Href> = {
  "signed-out": "/sign-in",
  unverified: "/verify-email",
  "no-profile": "/profile-setup",
};

export default function Join() {
  const { code } = useLocalSearchParams<{ code: string }>();
  const { session } = useSession();
  if (session.state === "ready") {
    return <Redirect href={{ pathname: "/code", params: { c: code } }} />;
  }
  savePendingCode(code);
  return <Redirect href={NOT_READY[session.state] ?? "/sign-in"} />;
}
