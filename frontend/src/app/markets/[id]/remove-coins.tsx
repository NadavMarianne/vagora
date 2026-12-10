// Removing coins from your own balance, to fix a mistake like an allowance paid too early
// (decision 0034). Only your own coins, and they vanish: nobody gets them. It asks first, since
// it can't be undone, and your history shows it with the reason. Opened from the market menu.
import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import {
    Body,
    Button,
    ErrorText,
    Field,
    Loading,
    Screen,
} from "@/components/ui";
import { api } from "@/lib/api";
import { openPage } from "@/lib/open-page";
import type { Market } from "@/lib/types";
import { useAction } from "@/lib/use-action";
import { useLoad } from "@/lib/use-load";

export default function RemoveCoinsScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const { data: market, error } = useLoad(
        useCallback(() => api<Market>(`/markets/${id}`), [id]),
    );
    const [amount, setAmount] = useState(0);
    const [note, setNote] = useState("");
    // Done: back to the market, where the new balance and the history line show.
    const removing = useAction(async () => openPage(`/markets/${id}`));

    if (!market) {
        return (
            <Screen>
                <ErrorText>{error}</ErrorText>
                {!error && <Loading />}
            </Screen>
        );
    }
    const coins = `${amount.toLocaleString()} ${market.currency_name}`;

    function remove() {
        if (amount <= 0 || !market || amount > market.my_balance) return;
        Alert.alert(
            `Remove ${coins}?`,
            "They leave your balance for good. Nobody gets them.",
            [
                { text: "Back", style: "cancel" },
                {
                    text: "Remove",
                    style: "destructive",
                    onPress: () =>
                        removing.run(() =>
                            api(`/markets/${id}/remove`, {
                                method: "POST",
                                body: { amount, note },
                            }),
                        ),
                },
            ],
        );
    }

    return (
        <Screen>
            <Body>
                For fixing a mistake, like an allowance paid too early. The
                coins leave your balance and nobody gets them. Your history
                shows it, with the reason.
            </Body>
            <Body>
                You have {market.my_balance.toLocaleString()}{" "}
                {market.currency_name}.
            </Body>
            <Field
                label="How many"
                value={amount ? String(amount) : ""}
                onChangeText={(text) =>
                    setAmount(Number(text.replace(/\D/g, "")) || 0)
                }
                keyboardType="number-pad"
            />
            <Field
                label="Why (optional)"
                value={note}
                onChangeText={setNote}
                maxLength={100}
                placeholder="Allowance paid too early"
            />
            <View style={styles.buttons}>
                <View style={styles.half}>
                    <Button
                        title="Back"
                        kind="secondary"
                        onPress={() => openPage(`/markets/${id}`)}
                    />
                </View>
                <View style={styles.half}>
                    <Button title="Remove" kind="bad" onPress={remove} />
                </View>
            </View>
            {amount > market.my_balance && (
                <ErrorText>{"You don't have that many."}</ErrorText>
            )}
            <ErrorText>{removing.error}</ErrorText>
        </Screen>
    );
}

const styles = StyleSheet.create({
    buttons: { flexDirection: "row", gap: 8 },
    half: { flex: 1 },
});
