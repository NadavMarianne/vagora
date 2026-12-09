// The tour (decision 0033): the first time someone opens the app, a card asks whether they'd like
// a tour. The tour walks through the app by itself: each step opens a screen and a card at the
// bottom presents it, with Back, Next and End. It can be taken again from the menu. Whether the
// first card was answered is kept on the phone, per person.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { usePathname } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/ui";
import { api } from "@/lib/api";
import { openPage } from "@/lib/open-page";
import { useSession } from "@/lib/session";
import { useStyles } from "@/lib/theme";
import type { Theme } from "@/lib/themes";
import type { Market } from "@/lib/types";

type Step = { path: string; title: string; text: string };

/** The tour's steps. The market's screens are shown in your first market, if you have one. */
function stepsFor(market: Market | null): Step[] {
  const home: Step = {
    path: "/",
    title: "Home",
    text:
      "Your markets are listed here, with orders waiting for you and what happened lately. " +
      "The bell at the top shows your notifications, and ☰ opens the menu with every page.",
  };
  const inMarket: Step[] = market
    ? [
        {
          path: `/markets/${market.id}`,
          title: "A market",
          text:
            `Each market has its own currency, like ${market.currency_name} here. This is your ` +
            "balance. Coins come in from allowances, gifts and sales, and you spend them in the " +
            "store.",
        },
        {
          path: `/markets/${market.id}/store`,
          title: "The store",
          text:
            "Members sell things here for the market's currency. Tap a product to see who sells " +
            "it and buy it. With New product you can add something you'd like, and ask members " +
            "to sell it.",
        },
        {
          path: `/markets/${market.id}/orders`,
          title: "Orders",
          text:
            "Everything you bought or sold. The price is held when you buy, and goes on when the " +
            "order is done. Open an order to see what happens next.",
        },
        {
          path: `/markets/${market.id}/games`,
          title: "Games",
          text: "Play with other members using your coins. Open a table, or join one that's waiting.",
        },
        {
          path: `/markets/${market.id}/members`,
          title: "Members",
          text: "Everyone in this market. Tap someone to see more, or invite people by their username.",
        },
        {
          path: `/markets/${market.id}/codes`,
          title: "Codes & links",
          text:
            "Make a code to invite anyone, even someone without the app, or to give a gift. " +
            "Share its link in WhatsApp: it opens right on the code.",
        },
        {
          path: `/markets/${market.id}/settings`,
          title: "Market settings",
          text:
            "How this market works: its name, its currency, and allowances, which are coins " +
            "everyone gets on a schedule.",
        },
      ]
    : [];
  return [
    home,
    ...inMarket,
    {
      path: "/notifications",
      title: "Notifications",
      text: "Everything that happens: orders, gifts, invites and more. Tap one to go there.",
    },
    {
      path: "/",
      title: "That's the tour!",
      text: market
        ? "Have fun. You can take the tour again anytime from the ☰ menu."
        : "Create a market, or use a code someone gave you, to get started. You can take the " +
          "tour again anytime from the ☰ menu.",
    },
  ];
}

type TourContext = {
  /** Whether the first card was answered (or still reading that). */
  asked: boolean | null;
  steps: Step[];
  /** The step being shown, or null when the tour isn't running. */
  step: number | null;
  start: () => void;
  skip: () => void;
  go: (step: number) => void;
  end: () => void;
};

const Context = createContext<TourContext | null>(null);

const keyOf = (uid: string) => `tour:${uid}`;

export function TourProvider({ children }: { children: React.ReactNode }) {
  const { session } = useSession();
  const uid = session.state === "ready" ? session.user.uid : null;
  const [asked, setAsked] = useState<{ uid: string; asked: boolean } | null>(null);
  const [steps, setSteps] = useState<Step[]>([]);
  const [step, setStep] = useState<number | null>(null);

  useEffect(() => {
    if (!uid) return;
    let current = true;
    AsyncStorage.getItem(keyOf(uid))
      .catch(() => null)
      .then((saved) => {
        if (current) setAsked({ uid, asked: saved !== null });
      });
    return () => {
      current = false;
    };
  }, [uid]);

  const markAsked = useCallback(() => {
    if (!uid) return;
    setAsked({ uid, asked: true });
    AsyncStorage.setItem(keyOf(uid), "asked").catch(() => {});
  }, [uid]);

  const go = (next: number, list = steps) => {
    setStep(next);
    openPage(list[next].path);
  };

  const value: TourContext = {
    asked: asked && asked.uid === uid ? asked.asked : null,
    steps,
    step,
    start: () => {
      markAsked();
      api<Market[]>("/markets")
        .catch(() => [] as Market[])
        .then((markets) => {
          const list = stepsFor(markets[0] ?? null);
          setSteps(list);
          go(0, list);
        });
    },
    skip: markAsked,
    go: (next) => go(next),
    end: () => setStep(null),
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

/** The first card (take the tour, or skip it), and the tour's card while it runs. */
export function Tour() {
  const tour = useTour();
  return (
    <>
      <FirstCard />
      {tour.step !== null && tour.steps[tour.step] && <StepCard />}
    </>
  );
}

function FirstCard() {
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
    tour.asked === false &&
    tour.step === null &&
    settledOn === path &&
    !NOT_ON.some((start) => path.startsWith(start));
  return (
    <Modal visible={asking} transparent animationType="fade" statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <Text style={styles.title}>Welcome to vagora!</Text>
          <Text style={styles.text}>
            Would you like a quick tour? It shows you around the app, one screen at a time.
          </Text>
          <Button title="Show me around" onPress={tour.start} />
          <Button title="Skip" kind="secondary" onPress={tour.skip} />
        </View>
      </View>
    </Modal>
  );
}

function StepCard() {
  const styles = useStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const tour = useTour();
  const index = tour.step ?? 0;
  const step = tour.steps[index];
  const last = index === tour.steps.length - 1;
  return (
    // Covers the screen, so taps go to the tour while it runs; the screen still shows through.
    <View style={[StyleSheet.absoluteFill, styles.dim]}>
      <View style={[styles.stepCard, { marginBottom: insets.bottom + 12 }]}>
        <View style={styles.top}>
          <Text style={styles.count}>
            {index + 1} of {tour.steps.length}
          </Text>
          {!last && (
            <Pressable onPress={tour.end} accessibilityRole="button" hitSlop={10}>
              <Text style={styles.endText}>End tour</Text>
            </Pressable>
          )}
        </View>
        <Text style={styles.title}>{step.title}</Text>
        <Text style={styles.text}>{step.text}</Text>
        <View style={styles.row}>
          {index > 0 && (
            <View style={styles.grow}>
              <Button title="Back" kind="secondary" onPress={() => tour.go(index - 1)} />
            </View>
          )}
          <View style={styles.grow}>
            <Button
              title={last ? "Done" : "Next"}
              onPress={() => (last ? tour.end() : tour.go(index + 1))}
            />
          </View>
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
    dim: { justifyContent: "flex-end", paddingHorizontal: 12, backgroundColor: "#00000044" },
    stepCard: {
      backgroundColor: t.colors.surface,
      borderWidth: 2,
      borderColor: t.colors.primary,
      borderRadius: t.radius.card,
      padding: 18,
      gap: 10,
      boxShadow: "0 6px 24px #00000066",
    },
    top: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    count: { fontSize: 12, fontFamily: t.fonts.bold, color: t.colors.primary, letterSpacing: 1 },
    endText: { fontSize: 13, fontFamily: t.fonts.bold, color: t.colors.muted },
    title: { fontSize: 20, fontFamily: t.fonts.heading, color: t.colors.text },
    text: { fontSize: 15, fontFamily: t.fonts.regular, color: t.colors.text, lineHeight: 21 },
    row: { flexDirection: "row", gap: 10, marginTop: 4 },
    grow: { flex: 1 },
  });
}
