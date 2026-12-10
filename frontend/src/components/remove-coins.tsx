import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { Body, Button, ErrorText, Field } from "@/components/ui";
import { api } from "@/lib/api";
import { useStyles } from "@/lib/theme";
import type { Theme } from "@/lib/themes";
import type { Market } from "@/lib/types";
import { useAction } from "@/lib/use-action";

/** Removing coins from your own balance, to fix a mistake like an allowance paid too early.
 * Only your own coins, and they vanish: nobody gets them. It asks first, since it can't be
 * undone, and your history shows it with the reason. */
export function RemoveCoins({ market, onRemoved }: { market: Market; onRemoved: () => void }) {
  const styles = useStyles(makeStyles);
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(0);
  const [note, setNote] = useState("");
  const removing = useAction(async () => onRemoved());
  const coins = `${amount.toLocaleString()} ${market.currency_name}`;

  function close() {
    setOpen(false);
    setAmount(0);
    setNote("");
  }

  function remove() {
    if (amount <= 0 || amount > market.my_balance) return;
    Alert.alert(`Remove ${coins}?`, "They leave your balance for good. Nobody gets them.", [
      { text: "Back", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: () =>
          removing.run(async () => {
            await api(`/markets/${market.id}/remove`, {
              method: "POST",
              body: { amount, note },
            });
            close();
          }),
      },
    ]);
  }

  if (!open) {
    return <Button title="Remove coins" kind="secondary" onPress={() => setOpen(true)} />;
  }
  return (
    <View style={styles.box}>
      <Text style={styles.heading}>Remove coins</Text>
      <Body>
        For fixing a mistake, like an allowance paid too early. The coins leave your balance and
        nobody gets them. Your history shows it, with the reason.
      </Body>
      <Field
        label="How many"
        value={amount ? String(amount) : ""}
        onChangeText={(text) => setAmount(Number(text.replace(/\D/g, "")) || 0)}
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
          <Button title="Back" kind="secondary" onPress={close} />
        </View>
        <View style={styles.half}>
          <Button title="Remove" kind="bad" onPress={remove} />
        </View>
      </View>
      {amount > market.my_balance && <ErrorText>{"You don't have that many."}</ErrorText>}
      <ErrorText>{removing.error}</ErrorText>
    </View>
  );
}

const makeStyles = (t: Theme) =>
  StyleSheet.create({
    box: { gap: 8 },
    heading: { fontSize: 18, fontFamily: t.fonts.bold, color: t.colors.text, marginTop: 8 },
    buttons: { flexDirection: "row", gap: 8 },
    half: { flex: 1 },
  });
