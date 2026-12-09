// Codes & links (decision 0032): create a code with a message and a gift, share it, and see or
// cancel the codes you made. The gifts are held from your balance when the code is created.
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import {
    Modal,
    Pressable,
    Share,
    StyleSheet,
    Switch,
    Text,
    View,
} from "react-native";

import { Chips } from "@/components/controls";
import { DurationPicker } from "@/components/duration-picker";
import { Tappable } from "@/components/tappable";
import {
    Body,
    Button,
    ErrorText,
    Field,
    Heading,
    Loading,
    Screen,
} from "@/components/ui";
import { WelcomeGift } from "@/components/welcome-gift";
import { LOOKS, lookOf } from "@/components/welcome-looks";
import { API_URL } from "@/config";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useStyles, useTheme } from "@/lib/theme";
import type { Theme } from "@/lib/themes";
import { Tip } from "@/lib/tour";
import type { CodeStyle, CodeUsed, InviteCode, Market } from "@/lib/types";
import { useAction } from "@/lib/use-action";
import { useLoad } from "@/lib/use-load";

type CodesPage = { market: Market; codes: InviteCode[] };

const STATUS: Record<InviteCode["status"], string> = {
    active: "Active",
    used_up: "Used up",
    cancelled: "Cancelled",
    expired: "Expired",
};

/** The code's link: it opens the app on the code, or a page to get the app. */
function codeLink(code: InviteCode): string {
    return `${API_URL}/join/${code.code.replace("-", "")}`;
}

/** Copies a code, and says so for a moment. */
function useCopy() {
    const [copied, setCopied] = useState(false);
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 2000);
        return () => clearTimeout(timer);
    }, [copied]);
    const copy = (code: string) => {
        Clipboard.setStringAsync(code)
            .then(() => setCopied(true))
            .catch(() => {});
    };
    return { copied, copy };
}

/** A button that asks for a second tap ("Tap again") before it does anything. */
function useArmed() {
    const [armed, setArmed] = useState(false);
    useEffect(() => {
        if (!armed) return;
        const timer = setTimeout(() => setArmed(false), 4000);
        return () => clearTimeout(timer);
    }, [armed]);
    return { armed, arm: () => setArmed(true) };
}

function share(code: InviteCode, market: Market) {
    Share.share({
        message: `A code for the ${market.name} market on vagora: ${codeLink(code)}`,
    }).catch(() => {});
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
    const [showGift, setShowGift] = useState(true);
    const [look, setLook] = useState<CodeStyle>("classic");
    const [preview, setPreview] = useState<CodeUsed | null>(null);
    const { session } = useSession();
    const { copied, copy } = useCopy();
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
                    show_gift: showGift,
                    style: look,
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
        setShowGift(true);
        setLook("classic");
    };

    // What whoever uses the code will see, with the form as it is now.
    const showPreview = () =>
        setPreview({
            market_id: market.id,
            market_name: market.name,
            currency_name: market.currency_name,
            from_name:
                session.state === "ready" ? session.profile.display_name : "",
            message: message.trim(),
            gift,
            joined: true,
            style: look,
        });

    return (
        <Screen>
            <Tip id="codes" title="Codes & links">
                {
                    "Make a code to invite someone or give a gift. Share its link: it opens the app right on the code, or the download if they don’t have it yet."
                }
            </Tip>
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
                    <View style={[styles.wide, styles.actions]}>
                        <View style={styles.action}>
                            <Button
                                title="Share link"
                                onPress={() => share(made, market)}
                            />
                        </View>
                        <View style={styles.action}>
                            <Button
                                title={copied ? "Copied!" : "Copy"}
                                kind="secondary"
                                onPress={() => copy(made.code)}
                            />
                        </View>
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
                    <View style={styles.headingRow}>
                        <Heading>New code</Heading>
                        <HideGift
                            hide={!showGift}
                            onChange={(hide) => setShowGift(!hide)}
                        />
                    </View>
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
                        min={60}
                        max={365 * 86400}
                    />
                    <Chips
                        label="How it looks when opened"
                        options={LOOKS}
                        selected={[look]}
                        onChange={([value]) => setLook(value)}
                    />
                    <Button
                        title="Preview"
                        kind="secondary"
                        onPress={showPreview}
                    />
                    <WelcomeGift
                        used={preview}
                        onClose={() => setPreview(null)}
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
                    onShare={() => share(code, market)}
                    onCancel={() =>
                        cancelling.run(async () => {
                            await api(
                                `/markets/${id}/codes/${code.id}/cancel`,
                                { method: "POST" },
                            );
                            // Cancelling the code shown above brings the form back.
                            if (made?.id === code.id) another();
                        })
                    }
                    onDismiss={() =>
                        cancelling.run(() =>
                            api(`/markets/${id}/codes/${code.id}/dismiss`, {
                                method: "POST",
                            }),
                        )
                    }
                    onShowGift={(show_gift) =>
                        cancelling.run(() =>
                            api(`/markets/${id}/codes/${code.id}`, {
                                method: "PATCH",
                                body: { show_gift },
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
    onDismiss,
    onShowGift,
}: {
    code: InviteCode;
    currency: string;
    onShare: () => void;
    onCancel: () => void;
    onDismiss: () => void;
    onShowGift: (show: boolean) => void;
}) {
    const styles = useStyles(makeStyles);
    const cancel = useArmed();
    const dismiss = useArmed();
    const { copied, copy } = useCopy();
    const [open, setOpen] = useState(false);
    const active = code.status === "active";
    return (
        <View style={styles.row}>
            <View style={styles.rowTop}>
                <Tappable
                    onPress={() => copy(code.code)}
                    accessibilityRole="button"
                    accessibilityLabel={`Copy ${code.code}`}
                >
                    <Text style={styles.code}>{code.code}</Text>
                </Tappable>
                <Text style={styles.muted}>
                    {copied ? "Copied!" : STATUS[code.status]}
                </Text>
            </View>
            <Text style={styles.muted}>
                {code.uses - code.uses_left} of {code.uses} used
                {active ? ` · valid until ${when(code.expires_at)}` : ""}
            </Text>
            <CodeDetails
                code={open ? code : null}
                currency={currency}
                onClose={() => setOpen(false)}
                onShowGift={onShowGift}
            />
            <View style={styles.actions}>
                <View style={styles.action}>
                    <Button
                        title="Details"
                        kind="secondary"
                        onPress={() => setOpen(true)}
                    />
                </View>
                {active ? (
                    <>
                        <View style={styles.action}>
                            <Button
                                title="Share"
                                kind="secondary"
                                onPress={onShare}
                            />
                        </View>
                        <View style={styles.action}>
                            {cancel.armed ? (
                                <Button
                                    title="Tap again"
                                    kind="bad"
                                    onPress={onCancel}
                                />
                            ) : (
                                <Button
                                    title="Cancel"
                                    kind="secondary"
                                    onPress={cancel.arm}
                                />
                            )}
                        </View>
                    </>
                ) : (
                    <View style={styles.action}>
                        {dismiss.armed ? (
                            <Button
                                title="Tap again"
                                kind="bad"
                                onPress={onDismiss}
                            />
                        ) : (
                            <Button
                                title="Dismiss"
                                kind="secondary"
                                onPress={dismiss.arm}
                            />
                        )}
                    </View>
                )}
            </View>
        </View>
    );
}

/** "Dec 11, 2026, 9:00 PM" in the phone's own format. */
function when(moment: string): string {
    return new Date(moment).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
    });
}

/** A pop-up with everything about a code. Shown while `code` is set. */
function CodeDetails({
    code,
    currency,
    onClose,
    onShowGift,
}: {
    code: InviteCode | null;
    currency: string;
    onClose: () => void;
    onShowGift: (show: boolean) => void;
}) {
    const styles = useStyles(makeStyles);
    const coins = (n: number) => `${n.toLocaleString()} ${currency}`;
    return (
        <Modal
            visible={code !== null}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <Pressable style={styles.dim} onPress={onClose}>
                {code && (
                    <Pressable style={styles.popup} onPress={() => {}}>
                        <Text style={styles.popupCode} selectable>
                            {code.code}
                        </Text>
                        <Text style={styles.popupStatus}>
                            {STATUS[code.status]}
                        </Text>

                        <Text style={styles.label}>Message</Text>
                        <Text
                            style={[
                                styles.value,
                                code.message !== "" && styles.quote,
                            ]}
                        >
                            {code.message ? `“${code.message}”` : "No message"}
                        </Text>

                        <Text style={styles.label}>Gift</Text>
                        <Text style={styles.value}>
                            {code.gift > 0
                                ? `${coins(code.gift)} for each person`
                                : "No gift, just the message"}
                        </Text>
                        {code.status === "active" && code.gift > 0 && (
                            <Text style={styles.muted}>
                                {coins(code.gift * code.uses_left)} still held
                                for it
                            </Text>
                        )}
                        <View style={styles.smallToggle}>
                            <HideGift
                                hide={!code.show_gift}
                                onChange={(hide) => onShowGift(!hide)}
                            />
                        </View>

                        <Text style={styles.label}>Looks</Text>
                        <Text style={styles.value}>
                            {lookOf(code.style).label}
                        </Text>

                        <Text style={styles.label}>Used</Text>
                        <Text style={styles.value}>
                            {code.uses - code.uses_left} of {code.uses}{" "}
                            {code.uses === 1 ? "use" : "uses"}
                        </Text>

                        <Text style={styles.label}>
                            {code.status === "active"
                                ? "Valid until"
                                : "Was valid until"}
                        </Text>
                        <Text style={styles.value}>
                            {when(code.expires_at)}
                        </Text>

                        <Text style={styles.label}>Created</Text>
                        <Text style={styles.value}>
                            {when(code.created_at)}
                        </Text>

                        <View style={styles.close}>
                            <Button
                                title="Close"
                                kind="secondary"
                                onPress={onClose}
                            />
                        </View>
                    </Pressable>
                )}
            </Pressable>
        </Modal>
    );
}

/** A small "Hide gift value" switch, with a ? that explains it. */
function HideGift({
    hide,
    onChange,
}: {
    hide: boolean;
    onChange: (hide: boolean) => void;
}) {
    const styles = useStyles(makeStyles);
    const t = useTheme();
    const [help, setHelp] = useState(false);
    return (
        <View style={styles.hideGift}>
            <Text style={styles.hideLabel}>Hide gift value</Text>
            <Switch
                value={hide}
                onValueChange={onChange}
                trackColor={{ true: t.colors.primary, false: t.colors.border }}
                thumbColor={hide ? t.colors.onPrimary : t.colors.muted}
            />
            <Tappable
                onPress={() => setHelp(true)}
                style={styles.help}
                accessibilityRole="button"
                accessibilityLabel="What does this mean?"
            >
                <Text style={styles.helpText}>?</Text>
            </Tappable>
            <Modal
                visible={help}
                transparent
                animationType="fade"
                onRequestClose={() => setHelp(false)}
            >
                <Pressable style={styles.dim} onPress={() => setHelp(false)}>
                    <View style={[styles.popup, styles.helpPopup]}>
                        <Text style={styles.popupTitle}>Hide gift value</Text>
                        <Text style={styles.value}>
                            When it’s on, whoever uses the code sees “+???”
                            instead of the amount, and finds out how much they
                            got only when they open it. A little surprise.
                        </Text>
                        <Text style={styles.value}>
                            Your message is always a surprise: it shows only
                            once the code is opened.
                        </Text>
                        <View style={styles.close}>
                            <Button
                                title="Got it"
                                kind="secondary"
                                onPress={() => setHelp(false)}
                            />
                        </View>
                    </View>
                </Pressable>
            </Modal>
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
        dim: {
            flex: 1,
            justifyContent: "center",
            padding: 24,
            backgroundColor: "rgba(0,0,0,0.55)",
        },
        popup: {
            gap: 4,
            padding: 20,
            borderRadius: t.radius.card,
            borderWidth: t.borderWidth,
            borderColor: t.colors.border,
            backgroundColor: t.colors.surface,
        },
        popupCode: {
            fontFamily: t.fonts.bold,
            fontSize: 28,
            letterSpacing: 2.5,
            color: t.colors.text,
            textAlign: "center",
        },
        popupStatus: {
            fontFamily: t.fonts.regular,
            fontSize: 14,
            color: t.colors.muted,
            textAlign: "center",
            marginBottom: 8,
        },
        label: {
            fontFamily: t.fonts.bold,
            fontSize: 13,
            color: t.colors.muted,
            marginTop: 10,
        },
        value: {
            fontFamily: t.fonts.regular,
            fontSize: 16,
            color: t.colors.text,
        },
        quote: { fontStyle: "italic" },
        close: { marginTop: 18 },
        smallToggle: { marginTop: 10 },
        headingRow: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
        },
        hideGift: { flexDirection: "row", alignItems: "center", gap: 2 },
        hideLabel: {
            fontFamily: t.fonts.regular,
            fontSize: 13,
            color: t.colors.muted,
        },
        help: {
            width: 22,
            height: 22,
            borderRadius: 11,
            borderWidth: 1.5,
            borderColor: t.colors.muted,
            alignItems: "center",
            justifyContent: "center",
        },
        helpText: {
            fontFamily: t.fonts.bold,
            fontSize: 13,
            color: t.colors.muted,
        },
        helpPopup: { gap: 10 },
        popupTitle: {
            fontFamily: t.fonts.bold,
            fontSize: 20,
            color: t.colors.text,
            marginBottom: 8,
        },
        actions: { flexDirection: "row", gap: 8 },
        action: { flex: 1 },
    });
