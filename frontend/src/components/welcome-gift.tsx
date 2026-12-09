// The moment after using an invite code: gold coins burst out, the gift counts up, and the
// creator's message shows (decision 0032). Tap to continue. The code's look (components/welcome-looks.tsx)
// sets the background and what moves behind it.
import { useEffect, useState } from "react";
import {
    Animated,
    Easing,
    Modal,
    Pressable,
    StyleSheet,
    Text,
    View,
} from "react-native";

import { GOLD } from "@/components/shine";
import { LookLayer, lookOf } from "@/components/welcome-looks";
import type { CodeUsed } from "@/lib/types";

const COINS = 18;

export function WelcomeGift({
    used,
    onClose,
}: {
    used: CodeUsed | null;
    onClose: () => void;
}) {
    return (
        <Modal
            visible={used !== null}
            transparent
            animationType="fade"
            statusBarTranslucent
            navigationBarTranslucent
            onRequestClose={onClose}
        >
            {used && <Moment used={used} onClose={onClose} />}
        </Modal>
    );
}

function Moment({ used, onClose }: { used: CodeUsed; onClose: () => void }) {
    const [burst] = useState(() => new Animated.Value(0));
    const [pop] = useState(() => new Animated.Value(0));
    const [fade] = useState(() => new Animated.Value(0));
    const [shown, setShown] = useState(0);
    const [coins] = useState(() =>
        Array.from({ length: COINS }, (_, i) => ({
            angle: (i / COINS) * 2 * Math.PI + Math.random() * 0.4,
            reach: 120 + Math.random() * 80,
            size: 16 + Math.random() * 14,
            spin: Math.random() > 0.5 ? 1 : -1,
        })),
    );

    useEffect(() => {
        Animated.sequence([
            Animated.parallel([
                Animated.timing(burst, {
                    toValue: 1,
                    duration: 1600,
                    easing: Easing.out(Easing.cubic),
                    useNativeDriver: true,
                }),
                Animated.spring(pop, {
                    toValue: 1,
                    friction: 4,
                    tension: 70,
                    useNativeDriver: true,
                }),
            ]),
        ]).start();
        // The message fades in after the coins.
        Animated.timing(fade, {
            toValue: 1,
            duration: 700,
            delay: 900,
            useNativeDriver: true,
        }).start();
        if (used.gift <= 0) return;
        const count = new Animated.Value(0);
        const id = count.addListener(({ value }) =>
            setShown(Math.round(value)),
        );
        Animated.timing(count, {
            toValue: used.gift,
            duration: 1100,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: false,
        }).start();
        return () => count.removeListener(id);
    }, [burst, pop, fade, used.gift]);

    return (
        <Pressable
            style={[
                styles.screen,
                { experimental_backgroundImage: lookOf(used.style).background },
            ]}
            onPress={onClose}
            accessibilityLabel="Continue"
        >
            <LookLayer style={used.style} />
            <View style={styles.middle}>
                <Text style={styles.welcome}>
                    {used.joined
                        ? `Welcome to ${used.market_name}`
                        : `A gift in ${used.market_name}`}
                </Text>
                <View style={styles.origin}>
                    {coins.map((coin, i) => {
                        const move = (to: number) =>
                            burst.interpolate({
                                inputRange: [0, 1],
                                outputRange: [0, to],
                            });
                        return (
                            <Animated.View
                                key={i}
                                style={[
                                    styles.coin,
                                    {
                                        width: coin.size,
                                        height: coin.size,
                                        borderRadius: coin.size / 2,
                                        opacity: burst.interpolate({
                                            inputRange: [0, 0.7, 1],
                                            outputRange: [1, 1, 0],
                                        }),
                                        transform: [
                                            {
                                                translateX: move(
                                                    Math.cos(coin.angle) *
                                                        coin.reach,
                                                ),
                                            },
                                            {
                                                translateY: move(
                                                    Math.sin(coin.angle) *
                                                        coin.reach,
                                                ),
                                            },
                                            {
                                                rotate: burst.interpolate({
                                                    inputRange: [0, 1],
                                                    outputRange: [
                                                        "0deg",
                                                        `${coin.spin * 540}deg`,
                                                    ],
                                                }),
                                            },
                                        ],
                                    },
                                ]}
                            />
                        );
                    })}
                    <Animated.View
                        style={[
                            styles.bigCoin,
                            { transform: [{ scale: pop }] },
                        ]}
                    >
                        <View style={styles.bigCoinInner} />
                    </Animated.View>
                </View>
                {used.gift > 0 && (
                    <Animated.View
                        style={[styles.card, { transform: [{ scale: pop }] }]}
                    >
                        <Text style={styles.amount}>
                            +{shown.toLocaleString()}
                        </Text>
                        <Text style={styles.currency}>
                            {used.currency_name}
                        </Text>
                    </Animated.View>
                )}
                <Animated.View style={[styles.card, { opacity: fade }]}>
                    {used.message !== "" && (
                        <Text style={[styles.message, messageSize(used.message)]}>
                            “{used.message}”
                        </Text>
                    )}
                    <Text style={styles.from}>from {used.from_name}</Text>
                </Animated.View>
            </View>
            <Text style={styles.hint}>Tap to continue</Text>
        </Pressable>
    );
}

// The message is the main thing on the screen: big when short, smaller when long so it still fits.
function messageSize(message: string) {
    if (message.length <= 80) return { fontSize: 28, lineHeight: 38 };
    if (message.length <= 200) return { fontSize: 22, lineHeight: 30 };
    return { fontSize: 17, lineHeight: 24 };
}

const styles = StyleSheet.create({
    screen: {
        flex: 1,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: "#030619",
        paddingHorizontal: 28,
    },
    middle: { alignItems: "center", justifyContent: "center", gap: 18 },
    welcome: {
        color: "#FFFFFFBB",
        fontSize: 16,
        fontWeight: "600",
        textAlign: "center",
    },
    origin: {
        width: 84,
        height: 84,
        alignItems: "center",
        justifyContent: "center",
    },
    bigCoin: {
        width: 84,
        height: 84,
        borderRadius: 42,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: GOLD.base,
        borderWidth: 5,
        borderColor: GOLD.light,
        boxShadow: `0 0 28px ${GOLD.base}`,
    },
    bigCoinInner: {
        width: 50,
        height: 50,
        borderRadius: 25,
        borderWidth: 3,
        borderColor: GOLD.deep,
        borderStyle: "dashed",
    },
    coin: {
        position: "absolute",
        backgroundColor: GOLD.base,
        borderWidth: 3,
        borderColor: GOLD.light,
    },
    card: { alignItems: "center", gap: 6 },
    amount: {
        color: GOLD.light,
        fontSize: 56,
        fontWeight: "bold",
        fontVariant: ["tabular-nums"],
    },
    currency: { color: GOLD.base, fontSize: 20, fontWeight: "bold" },
    message: {
        color: "#FFFFFF",
        fontWeight: "bold",
        fontStyle: "italic",
        textAlign: "center",
    },
    from: { color: "#FFFFFFAA", fontSize: 15 },
    hint: {
        position: "absolute",
        bottom: 48,
        color: "#FFFFFF88",
        fontSize: 13,
    },
});
