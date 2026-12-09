// Using an invite code (decision 0032): type it, see what it gives, then join or take the gift.
// A link can open this page with the code already filled in (?c=K7Q4M2XP).
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Body, Button, ErrorText, Field, Screen } from "@/components/ui";
import { WelcomeGift } from "@/components/welcome-gift";
import { api, ApiError } from "@/lib/api";
import { useStyles } from "@/lib/theme";
import type { Theme } from "@/lib/themes";
import type { CodePreview, CodeUsed } from "@/lib/types";

export default function EnterCode() {
    const styles = useStyles(makeStyles);
    const { c } = useLocalSearchParams<{ c?: string }>();
    const [typed, setTyped] = useState(c ?? "");
    const [preview, setPreview] = useState<CodePreview | null>(null);
    const [used, setUsed] = useState<CodeUsed | null>(null);
    const [error, setError] = useState("");
    const [busy, setBusy] = useState(false);

    const problem = (e: unknown) =>
        setError(
            e instanceof ApiError
                ? e.message
                : "Something went wrong. Try again.",
        );

    async function check(code: string) {
        setError("");
        setPreview(null);
        if (code.trim() === "") return;
        setBusy(true);
        try {
            setPreview(
                await api<CodePreview>(
                    `/codes/${encodeURIComponent(code.trim())}`,
                ),
            );
        } catch (e) {
            problem(e);
        } finally {
            setBusy(false);
        }
    }

    // Opened from a link: check the code right away.
    useEffect(() => {
        if (!c) return;
        api<CodePreview>(`/codes/${encodeURIComponent(c)}`)
            .then(setPreview)
            .catch(problem);
    }, [c]);

    async function use() {
        if (!preview || busy) return;
        setError("");
        setBusy(true);
        try {
            setUsed(
                await api<CodeUsed>(
                    `/codes/${encodeURIComponent(preview.code)}/use`,
                    { method: "POST" },
                ),
            );
        } catch (e) {
            problem(e);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen>
            <Field
                label="Your code"
                value={typed}
                onChangeText={(text) => {
                    setTyped(text.toUpperCase());
                    setPreview(null);
                }}
                placeholder="K7Q4-M2XP"
                autoCapitalize="characters"
                autoCorrect={false}
                maxLength={12}
            />
            {!preview && (
                <Button title="Check the code" onPress={() => check(typed)} />
            )}
            <ErrorText>{error}</ErrorText>

            {preview && (
                <View style={styles.card}>
                    <Text style={styles.title}>
                        {preview.already_member ? "A gift in " : "Join "}
                        {preview.market_name}
                    </Text>
                    <Body>From {preview.from_name}</Body>
                    {preview.has_gift && (
                        <Text style={styles.gift}>
                            +
                            {preview.gift === null
                                ? "???"
                                : preview.gift.toLocaleString()}{" "}
                            {preview.currency_name}
                        </Text>
                    )}
                    <Button
                        title={
                            preview.already_member ? "Open the gift" : "Join"
                        }
                        kind="good"
                        onPress={use}
                    />
                </View>
            )}

            <WelcomeGift
                used={used}
                onClose={() => {
                    const marketId = used?.market_id;
                    setUsed(null);
                    if (marketId) router.replace(`/markets/${marketId}`);
                }}
            />
        </Screen>
    );
}

const makeStyles = (t: Theme) =>
    StyleSheet.create({
        card: {
            gap: 10,
            padding: 16,
            borderWidth: t.borderWidth,
            borderColor: t.colors.border,
            borderRadius: t.radius.card,
            backgroundColor: t.colors.surface,
        },
        title: { fontFamily: t.fonts.bold, fontSize: 20, color: t.colors.text },
        gift: { fontFamily: t.fonts.bold, fontSize: 24, color: t.colors.good },
    });
