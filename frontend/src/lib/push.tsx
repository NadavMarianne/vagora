// Push notifications (decision 0035): messages that reach the phone while the app is closed.
// Once you're logged in, the app asks to show notifications and tells the backend where this
// phone is (its Firebase Cloud Messaging address). Tapping a push opens the page it's about.
// While the app is open, news comes as the in-app banner instead (lib/live.tsx), so pushes are
// not shown on top of it. Logging out tells the backend to stop pushing to this phone.
//
// Pushes need a real build: Expo Go and the web can't get them, so there this does nothing.
import Constants, { ExecutionEnvironment } from "expo-constants";
import * as Notifications from "expo-notifications";
import { signOut } from "firebase/auth";
import { useEffect } from "react";
import { Platform } from "react-native";

import { api } from "@/lib/api";
import { auth } from "@/lib/firebase";
import { useNotifications } from "@/lib/notifications";
import { openPage } from "@/lib/open-page";
import { useSession } from "@/lib/session";

const canPush =
  Platform.OS !== "web" && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

// This phone's address, once known, so logging out can forget it.
let phoneToken: string | null = null;

if (canPush) {
  // While the app is open, the in-app banner shows the news, so the push stays quiet.
  // A test push (Settings → Notifications) shows anyway: that's the point of it.
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const test = notification.request.content.data?.test === "1";
      return {
        shouldShowBanner: test,
        shouldShowList: test,
        shouldPlaySound: test,
        shouldSetBadge: false,
      };
    },
  });
}

async function register(): Promise<void> {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Notifications",
      // Exported from a types file the linter can't follow.
      // eslint-disable-next-line import/namespace
      importance: Notifications.AndroidImportance.HIGH,
    });
  }
  let { granted, canAskAgain } = await Notifications.getPermissionsAsync();
  if (!granted && canAskAgain) ({ granted } = await Notifications.requestPermissionsAsync());
  if (!granted) return;
  await save((await Notifications.getDevicePushTokenAsync()).data);
}

async function save(token: string): Promise<void> {
  phoneToken = token;
  await api("/push/token", { method: "PUT", body: { token } });
}

/** Logs out, after telling the backend to stop pushing to this phone. */
export async function logOut(): Promise<void> {
  if (phoneToken) {
    const token = phoneToken;
    phoneToken = null;
    await api("/push/token/remove", { method: "POST", body: { token } }).catch(() => {});
  }
  await signOut(auth);
}

/** What a tapped push is about: the page to open and its saved notification. */
function tapped(response: Notifications.NotificationResponse): { path: string; id: number } {
  const request = response.notification.request;
  // Where Android keeps the push's data when it arrived while the app was closed.
  const trigger = request.trigger as { remoteMessage?: { data?: Record<string, string> } } | null;
  const data: Record<string, unknown> = { ...trigger?.remoteMessage?.data, ...request.content.data };
  return { path: String(data.path ?? ""), id: Number(data.id) || 0 };
}

// Taps already handled, so one isn't opened twice.
const handled = new Set<string>();

/** Sets up pushes for whoever is logged in. Shown once, inside the app's providers. */
export function PushSetup() {
  const { session } = useSession();
  const { markRead } = useNotifications();
  const ready = session.state === "ready";
  const last = Notifications.useLastNotificationResponse();

  useEffect(() => {
    if (!canPush || !ready) return;
    register().catch(() => {});
    // The address can change; the backend gets the new one.
    const listener = Notifications.addPushTokenListener((token) => {
      save(token.data).catch(() => {});
    });
    return () => listener.remove();
  }, [ready]);

  useEffect(() => {
    if (!canPush || !ready || !last) return;
    const key = last.notification.request.identifier;
    if (handled.has(key)) return;
    handled.add(key);
    const { path, id } = tapped(last);
    if (id) markRead(id);
    if (path) openPage(path);
  }, [ready, last, markRead]);

  return null;
}
