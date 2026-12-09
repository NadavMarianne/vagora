// The tour (decision 0033): the first time someone opens the app, a card asks whether they'd like
// a tour. If so, each screen shows a short tip the first time they open it, until they tap
// "Got it". It can be ended anytime and taken again from the menu. Kept on the phone, per person.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Modal, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ui";
import { useSession } from "@/lib/session";
import { useStyles } from "@/lib/theme";
import type { Theme } from "@/lib/themes";

/** "on": showing tips. "off": skipped or ended. null: not asked yet. */
type Choice = "on" | "off" | null;
type Saved = { choice: Choice; seen: string[] };

type TourContext = {
  /** Still reading what was saved, so nothing shows yet. */
  loading: boolean;
  choice: Choice;
  seen: string[];
  choose: (choice: "on" | "off") => void;
  markSeen: (id: string) => void;
  /** Takes the tour again from the start. */
  restart: () => void;
};

const Context = createContext<TourContext | null>(null);

const keyOf = (uid: string) => `tour:${uid}`;

async function load(uid: string): Promise<Saved> {
  try {
    const raw = await AsyncStorage.getItem(keyOf(uid));
    if (raw) return JSON.parse(raw) as Saved;
  } catch {}
  return { choice: null, seen: [] };
}

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const uid = session.state === "ready" ? session.user.uid : null;
  const [saved, setSaved] = useState<(Saved & { uid: string }) | null>(null);

  useEffect(() => {
    if (!uid) return;
    let current = true;
    load(uid).then((s) => {
      if (current) setSaved({ ...s, uid });
    });
    return () => {
      current = false;
    };
  }, [uid]);

  const save = useCallback(
    (change: (s: Saved) => Saved) => {
      if (!uid) return;
      setSaved((before) => {
        const base = before && before.uid === uid ? before : { choice: null, seen: [] };
        const next = change(base);
        AsyncStorage.setItem(keyOf(uid), JSON.stringify(next)).catch(() => {});
        return { ...next, uid };
      });
    },
    [uid],
  );

  const ready = saved !== null && saved.uid === uid;
  const value: TourContext = {
    loading: !ready,
    choice: ready ? saved.choice : null,
    seen: ready ? saved.seen : [],
    choose: (choice) => save((s) => ({ ...s, choice })),
    markSeen: (id) => save((s) => ({ ...s, seen: [...s.seen, id] })),
    restart: () => save(() => ({ choice: "on", seen: [] })),
  };
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useTour(): TourContext {
  const tour = useContext(Context);
  if (!tour) throw new Error("useTour is used outside TourProvider");
  return tour;
}

/** Not over a code being opened, so a welcome gift comes first. */
const NOT_ON = ["/code", "/join"];

/** The first card: take the tour, or skip it. Shows once the screen has settled. */
export function TourIntro() {
  const styles = useStyles(makeStyles);
  const tour = useTour();
  const path = usePathname();
  const [settledOn, setSettledOn] = useState<string | null>(null);
  useEffect(() => {
    // Wait a moment on each screen, so a link that moves on right away isn't covered.
    const timer = setTimeout(() => setSettledOn(path), 700);
    return () => clearTimeout(timer);
  }, [path]);

  const asking =
    !tour.loading &&
    tour.choice === null &&
    settledOn === path &&
    !NOT_ON.some((start) => path.startsWith(start));
  return (
    <Modal visible={asking} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Welcome to vagora!</Text>
          <Text style={styles.text}>
            Would you like a quick tour? A short tip will show on each screen the first time you
            open it. You can end it anytime, or take it later from the menu.
          </Text>
          <Button title="Take the tour" onPress={() => tour.choose("on")} />
          <Button title="Skip" kind="secondary" onPress={() => tour.choose("off")} />
        </View>
      </View>
    </Modal>
  );
}

/** A screen's tip, shown during the tour until it's seen. */
export function Tip({ id, title, children }: { id: string; title: string; children: string }) {
  const styles = useStyles(makeStyles);
  const tour = useTour();
  if (tour.loading || tour.choice !== "on" || tour.seen.includes(id)) return null;
  return (
    <View style={styles.tip}>
      <Text style={styles.tipLabel}>TOUR · {title}</Text>
      <Text style={styles.text}>{children}</Text>
      <View style={styles.row}>
        <View style={styles.grow}>
          <Button title="Got it" onPress={() => tour.markSeen(id)} />
        </View>
        <View style={styles.grow}>
          <Button title="End the tour" kind="secondary" onPress={() => tour.choose("off")} />
        </View>
      </View>
    </View>
  );
}

function makeStyles(t: Theme) {
  return StyleSheet.create({
    backdrop: {
      flex: 1,
      justifyContent: "center",
      padding: 24,
      backgroundColor: "#000000AA",
    },
    card: {
      backgroundColor: t.colors.surface,
      borderRadius: t.radius.card,
      padding: 20,
      gap: 14,
    },
    title: { fontSize: 22, fontFamily: t.fonts.heading, color: t.colors.text },
    text: { fontSize: 15, fontFamily: t.fonts.regular, color: t.colors.text, lineHeight: 21 },
    tip: {
      backgroundColor: t.colors.surface,
      borderWidth: 2,
      borderColor: t.colors.primary,
      borderRadius: t.radius.card,
      padding: 14,
      gap: 10,
    },
    tipLabel: { fontSize: 12, fontFamily: t.fonts.bold, color: t.colors.primary, letterSpacing: 1 },
    row: { flexDirection: "row", gap: 10 },
    grow: { flex: 1 },
  });
}
