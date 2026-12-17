import { useCallback, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { Chips } from "@/components/controls";
import { Tappable } from "@/components/tappable";
import { Button, ErrorText, Field, Heading, Info, Screen, Small } from "@/components/ui";
import { api } from "@/lib/api";
import { type Profile, useSession } from "@/lib/session";
import { useSetTheme, useStyles, useTheme } from "@/lib/theme";
import { type Theme, THEMES } from "@/lib/themes";
import { Mistake, useAction } from "@/lib/use-action";
import { useLoad } from "@/lib/use-load";

export default function SettingsScreen() {
  const styles = useStyles(makeStyles);
  const { session, setProfile } = useSession();
  const profile = session.state === "ready" ? session.profile : null;
  const [name, setName] = useState(profile?.display_name ?? "");
  const saving = useAction();
  const picking = useAction();
  const current = useTheme();
  const setTheme = useSetTheme();

  if (!profile) return null;

  return (
    <Screen>
      <Heading>Profile</Heading>
      <Field label="Display name" value={name} onChangeText={setName} maxLength={30} />
      <Small>Username: @{profile.username} (it can’t be changed)</Small>
      {name.trim() !== profile.display_name && (
        <Button
          title="Save name"
          onPress={() =>
            saving.run(async () => {
              if (!name.trim()) throw new Mistake("Your name can’t be empty.");
              setProfile(
                await api<Profile>("/me", { method: "PATCH", body: { display_name: name } }),
              );
            })
          }
        />
      )}
      <ErrorText>{saving.error}</ErrorText>

      <Heading>Look</Heading>
      <Info>Pick how the app looks for you. Everyone picks their own; others won’t see yours.</Info>
      <View style={styles.grid}>
        {THEMES.map((theme) => (
          <Preview
            key={theme.id}
            theme={theme}
            selected={theme.id === current.id}
            onPress={() => picking.run(() => setTheme(theme.id))}
          />
        ))}
      </View>
      <ErrorText>{picking.error}</ErrorText>

      <PushChoices />
    </Screen>
  );
}

type Topic = "orders" | "store" | "coins" | "members";
type Choice = "everything" | "important" | "urgent" | "off";
type PushSettings = Record<Topic, Choice>;

const TOPICS: { topic: Topic; label: string; about: string }[] = [
  { topic: "orders", label: "Orders", about: "New orders, deliveries, deadlines, disputes" },
  { topic: "store", label: "Store", about: "Requests to sell, new sellers, product changes" },
  { topic: "coins", label: "Coins", about: "Coins sent to you, your codes being used" },
  { topic: "members", label: "Members & invites", about: "Invites, people joining or leaving" },
];

const CHOICES: { value: Choice; label: string }[] = [
  { value: "everything", label: "Everything" },
  { value: "important", label: "Important" },
  { value: "urgent", label: "Urgent only" },
  { value: "off", label: "Off" },
];

/** How much each topic pushes to your phone (decision 0035). Saved on the server, so it's the
 * same on every phone you log into. Turning a topic off asks first. */
function PushChoices() {
  const styles = useStyles(makeStyles);
  const { data, error } = useLoad(useCallback(() => api<PushSettings>("/push/settings"), []));
  const [choices, setChoices] = useState<PushSettings | null>(null);
  const saving = useAction();
  const testing = useAction();
  // What the test notification did, line by line.
  const [report, setReport] = useState<string[] | null>(null);
  const shown = choices ?? data;

  function save(topic: Topic, choice: Choice) {
    if (!shown) return;
    const before = shown;
    setChoices({ ...shown, [topic]: choice });
    saving.run(async () => {
      try {
        setChoices(
          await api<PushSettings>("/push/settings", {
            method: "PATCH",
            body: { [topic]: choice },
          }),
        );
      } catch (e) {
        setChoices(before);
        throw e;
      }
    });
  }

  function choose(topic: Topic, label: string, choice: Choice) {
    if (choice !== "off") return save(topic, choice);
    Alert.alert(
      `Turn off ${label}?`,
      `You won’t get any push for ${label.toLowerCase()}, not even urgent ones like disputes or cancellations. They’ll still be in your notifications list.`,
      [
        { text: "Back", style: "cancel" },
        { text: "I understand", style: "destructive", onPress: () => save(topic, "off") },
      ],
    );
  }

  return (
    <>
      <Heading>Notifications</Heading>
      <Info>
        Choose how much each topic sends to your phone when the app is closed. Important means
        orange and red ones, urgent means only red ones. Everything still shows in your
        notifications list.
      </Info>
      <ErrorText>{error}</ErrorText>
      {shown &&
        TOPICS.map(({ topic, label, about }) => (
          <View key={topic} style={styles.topic}>
            <Chips
              label={label}
              options={CHOICES}
              selected={[shown[topic]]}
              onChange={([choice]) => choose(topic, label, choice)}
            />
            <Small>{about}</Small>
          </View>
        ))}
      <ErrorText>{saving.error}</ErrorText>
      <Button
        title="Send a test notification"
        kind="secondary"
        onPress={() =>
          testing.run(async () => {
            setReport(null);
            setReport((await api<{ lines: string[] }>("/push/test", { method: "POST" })).lines);
          })
        }
      />
      {report?.map((line) => (
        <Small key={line}>{line}</Small>
      ))}
      <ErrorText>{testing.error}</ErrorText>
      <Small>
        If nothing arrives, check that vagora may show notifications in your phone’s settings.
      </Small>
    </>
  );
}

/** A small card drawn in a theme's own colors, fonts, and shapes. */
function Preview({
  theme,
  selected,
  onPress,
}: {
  theme: Theme;
  selected: boolean;
  onPress: () => void;
}) {
  const styles = useStyles(makeStyles);
  const c = theme.colors;
  return (
    <Tappable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={`${theme.name}: ${theme.description}`}
      style={[styles.preview, selected && styles.previewSelected]}
    >
      <View
        style={[
          styles.swatch,
          { backgroundColor: c.background, borderRadius: Math.min(theme.radius.card, 14) },
        ]}
      >
        <View
          style={[
            styles.miniCard,
            {
              backgroundColor: c.balance,
              borderColor: c.border,
              borderWidth: theme.borderWidth,
              borderRadius: Math.min(theme.radius.card, 10),
              boxShadow: theme.shadow.card || undefined,
            },
          ]}
        >
          <Text style={{ fontFamily: theme.fonts.heading, fontSize: 18, color: c.balanceText }}>
            1,250
          </Text>
        </View>
        <View style={styles.pills}>
          <View
            style={[
              styles.pill,
              { backgroundColor: c.primary, borderRadius: Math.min(theme.radius.button, 8) },
            ]}
          />
          <View style={[styles.dot, { backgroundColor: c.good }]} />
          <View style={[styles.dot, { backgroundColor: c.warning }]} />
          <View style={[styles.dot, { backgroundColor: c.bad }]} />
        </View>
      </View>
      <Text style={styles.name}>{theme.name}</Text>
      <Text style={styles.description}>{theme.description}</Text>
    </Tappable>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    topic: { gap: 2 },
    preview: {
      width: "47%",
      flexGrow: 1,
      padding: 8,
      gap: 6,
      borderWidth: 2,
      borderColor: "transparent",
      borderRadius: 14,
    },
    previewSelected: { borderColor: t.colors.primary, backgroundColor: t.colors.surfaceAlt },
    swatch: { padding: 10, gap: 8, height: 96, justifyContent: "space-between" },
    miniCard: { paddingHorizontal: 10, paddingVertical: 6 },
    pills: { flexDirection: "row", alignItems: "center", gap: 6 },
    pill: { width: 36, height: 14 },
    dot: { width: 10, height: 10, borderRadius: 5 },
    name: { fontSize: 15, fontFamily: t.fonts.bold, color: t.colors.text },
    description: { fontSize: 12, fontFamily: t.fonts.regular, color: t.colors.muted },
  });
