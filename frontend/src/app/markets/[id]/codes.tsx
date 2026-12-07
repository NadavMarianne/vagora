// Codes & links (decision 0032): create a code with a message and a gift, share it, and see or
// cancel the codes you made. The gifts are held from your balance when the code is created.
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Share, StyleSheet, Text, View } from "react-native";

import { DurationPicker } from "@/components/duration-picker";
import {
    Body,
    Button,
    ErrorText,
    Field,
    Heading,
    Loading,
    Screen,
} from "@/components/ui";
import { api } from "@/lib/api";
import { useStyles } from "@/lib/theme";
import type { Theme } from "@/lib/themes";
import type { InviteCode, Market } from "@/lib/types";
import { useAction } from "@/lib/use-action";
import { useLoad } from "@/lib/use-load";

type CodesPage = { market: Market; codes: InviteCode[] };

const STATUS: Record<InviteCode["status"], string> = {
    active: "Active",
    used_up: "Used up",
    cancelled: "Cancelled",
    expired: "Expired",
};

/** What gets sent when sharing a code. */
function shareText(code: InviteCode, market: Market): string {
    const gift =
        code.gift > 0
            ? ` and get ${code.gift.toLocaleString()} ${market.currency_name}`
            : "";
    return `Join ${market.name} on vagora${gift}! Open the app, tap "Have a code?" and enter ${code.code}`;
}

export default function Codes() {
    const styles = useStyles(makeStyles);
    const { id } = useLocalSearchParams<{ id: string }>();
    const { data, error, reload } = useLoad(
        useCallback(async (): Promise<CodesPage> => {
            const [market, codes] = await Promise.all([
                api<Market>(`/markets/${id}`),
                api<InviteCode[]>(`/markets/${id}/codes`),
            ]);
            return { market, codes };
        }, [id]),
    );
    const [message, setMessage] = useState("");
    const [gift, setGift] = useState(0);
    const [uses, setUses] = useState(1);
    const [seconds, setSeconds] = useState(30 * 86400);
    const [made, setMade] = useState<InviteCode | null>(null);
    const [busy, setBusy] = useState(false);
    const creating = useAction(reload);
    const cancelling = useAction(reload);

    if (!data)
        return (
            <Screen>
                {error ? <ErrorText>{error}</ErrorText> : <Loading />}
            </Screen>
        );
    const { market, codes } = data;
    const total = gift * uses;

    // One code per tap: the button does nothing while a code is being made, and afterwards the
    // form is replaced by the new code until "Make another code".
    const create = async () => {
        if (busy) return;
        setBusy(true);
        await creating.run(async () => {
            const code = await api<InviteCode>(`/markets/${id}/codes`, {
                method: "POST",
                body: {
                    message: message.trim(),
                    gift,
                    uses,
                    expires_in_seconds: seconds,
                },
            });
            setMade(code);
        });
        setBusy(false);
    };

    const another = () => {
        setMade(null);
        setMessage("");
        setGift(0);
        setUses(1);
        setSeconds(30 * 86400);
    };

    return (
        <Screen>
            <Body>
                Anyone with a code can join the {market.name} market, even
                without an account yet, and see your message. If they’re already
                in, they just get the gift.
            </Body>

            {made ? (
                <View style={styles.made}>
                    <Text style={styles.madeLabel}>Your new code</Text>
                    <Text style={styles.bigCode} selectable>
                        {made.code}
                    </Text>
                    <View style={styles.wide}>
                        <Button
                            title="Share it"
                            onPress={() => {
                                Share.share({
                                    message: shareText(made, market),
                                }).catch(() => {});
                            }}
                        />
                    </View>
                    <View style={styles.wide}>
                        <Button
                            title="Make another code"
                            kind="secondary"
                            onPress={another}
                        />
                    </View>
                </View>
            ) : (
                <>
                    <Heading>New code</Heading>
                    <Field
                        label="Welcome message"
                        value={message}
                        onChangeText={setMessage}
                        placeholder="e.g. Welcome! Have fun."
                        multiline
                        maxLength={500}
                    />
                    <Field
                        label={`Gift for each person (${market.currency_name})`}
                        value={String(gift)}
                        onChangeText={(text) =>
                            setGift(Number(text.replace(/\D/g, "")) || 0)
                        }
                        keyboardType="number-pad"
                    />
                    <Field
                        label="How many people can use it"
                        value={String(uses)}
                        onChangeText={(text) =>
                            setUses(
                                Math.min(
                                    100,
                                    Number(text.replace(/\D/g, "")) || 0,
                                ),
                            )
                        }
                        keyboardType="number-pad"
                    />
                    <DurationPicker
                        label="It expires in"
                        seconds={seconds}
                        onChange={setSeconds}
                        min={600}
                        max={365 * 86400}
                    />
                    <Body>
                        {total > 0
                            ? `${total.toLocaleString()} ${market.currency_name} are held from your balance now. ` +
                              "Whatever isn’t used comes back when you cancel the code or it expires."
                            : "No gift: just your message."}
                    </Body>
                    <ErrorText>{creating.error}</ErrorText>
                    <Button
                        title={busy ? "Creating…" : "Create the code"}
                        onPress={create}
                    />
                </>
            )}

            <Heading>Your codes</Heading>
            {codes.length === 0 && (
                <Body>You haven’t made any codes here yet.</Body>
            )}
            {codes.map((code) => (
                <CodeRow
                    key={code.id}
                    code={code}
                    currency={market.currency_name}
                    onShare={() => {
                        Share.share({ message: shareText(code, market) }).catch(
                            () => {},
                        );
                    }}
                    onCancel={() =>
                        cancelling.run(() =>
                            api(`/markets/${id}/codes/${code.id}/cancel`, {
                                method: "POST",
                            }),
                        )
                    }
                />
            ))}
            <ErrorText>{cancelling.error}</ErrorText>
        </Screen>
    );
}

function CodeRow({
    code,
    currency,
    onShare,
    onCancel,
}: {
    code: InviteCode;
    currency: string;
    onShare: () => void;
    onCancel: () => void;
}) {
    const styles = useStyles(makeStyles);
    const [armed, setArmed] = useState(false);
    useEffect(() => {
        if (!armed) return;
        const timer = setTimeout(() => setArmed(false), 4000);
        return () => clearTimeout(timer);
    }, [armed]);
    const [open, setOpen] = useState(false);
    const active = code.status === "active";
    const coins = (n: number) => `${n.toLocaleString()} ${currency}`;
    return (
        <View style={styles.row}>
            <View style={styles.rowTop}>
                <Text style={styles.code} selectable>
                    {code.code}
                </Text>
                <Text style={styles.muted}>{STATUS[code.status]}</Text>
            </View>
            <Text style={styles.muted}>
                {code.uses - code.uses_left} of {code.uses} used
            </Text>
            {open && (
                <View style={styles.details}>
                    <Text style={styles.detail}>
                        Gift:{" "}
                        {code.gift > 0
                            ? `${coins(code.gift)} for each person`
                            : "none, just the message"}
                    </Text>
                    {active && code.gift > 0 && (
                        <Text style={styles.detail}>
                            Still held for it:{" "}
                            {coins(code.gift * code.uses_left)}
                        </Text>
                    )}
                    <Text style={styles.detail}>
                        Message: {code.message ? `“${code.message}”` : "none"}
                    </Text>
                    <Text style={styles.detail}>
                        Created {new Date(code.created_at).toLocaleString()}
                    </Text>
                    {active && (
                        <Text style={styles.detail}>
                            Expires {new Date(code.expires_at).toLocaleString()}
                        </Text>
                    )}
                </View>
            )}
            <View style={styles.actions}>
                <View style={styles.action}>
                    <Button
                        title={open ? "Hide details" : "Details"}
                        kind="secondary"
                        onPress={() => setOpen(!open)}
                    />
                </View>
                {active && (
                    <View style={styles.action}>
                        <Button
                            title="Share"
                            kind="secondary"
                            onPress={onShare}
                        />
                    </View>
                )}
                {active && (
                    <View style={styles.action}>
                        {armed ? (
                            <Button
                                title="Tap again"
                                kind="bad"
                                onPress={onCancel}
                            />
                        ) : (
                            <Button
                                title="Cancel"
                                kind="secondary"
                                onPress={() => setArmed(true)}
                            />
                        )}
                    </View>
                )}
            </View>
        </View>
    );
}

const makeStyles = (t: Theme) =>
    StyleSheet.create({
        made: {
            alignItems: "center",
            gap: 10,
            padding: 16,
            borderWidth: t.borderWidth,
            borderColor: t.colors.primary,
            borderRadius: t.radius.card,
            backgroundColor: t.colors.surface,
        },
        wide: { alignSelf: "stretch" },
        details: { gap: 4 },
        detail: {
            fontFamily: t.fonts.regular,
            fontSize: 14,
            color: t.colors.text,
        },
        madeLabel: {
            fontFamily: t.fonts.bold,
            fontSize: 14,
            color: t.colors.muted,
        },
        bigCode: {
            fontFamily: t.fonts.bold,
            fontSize: 34,
            letterSpacing: 3,
            color: t.colors.text,
            fontVariant: ["tabular-nums"],
        },
        row: {
            gap: 6,
            paddingVertical: 10,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: t.colors.border,
        },
        rowTop: {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
        },
        code: {
            fontFamily: t.fonts.bold,
            fontSize: 18,
            letterSpacing: 1.5,
            color: t.colors.text,
        },
        muted: {
            fontFamily: t.fonts.regular,
            fontSize: 13,
            color: t.colors.muted,
        },
        actions: { flexDirection: "row", gap: 8 },
        action: { flex: 1 },
    });
