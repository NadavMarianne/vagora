// The looks a code's welcome moment can have (decision 0032): each has its own background and
// something moving behind the gift, until the person taps to continue. The gold coins and the
// gift stay the same in all of them.
import { useEffect, useState } from "react";
import {
    Animated,
    Easing,
    StyleSheet,
    Text,
    useWindowDimensions,
    View,
} from "react-native";

import type { CodeStyle } from "@/lib/types";

/** Each look, in the order they're offered, with its name and background. */
export const LOOKS: { value: CodeStyle; label: string; background: string }[] =
    [
        {
            value: "classic",
            label: "Classic",
            background: "linear-gradient(180deg, #030619 0%, #0B1235 100%)",
        },
        {
            value: "celebration",
            label: "Celebration",
            background:
                "linear-gradient(170deg, #12103A 0%, #3B1A6B 55%, #8A2D73 100%)",
        },
        {
            value: "hearts",
            label: "Hearts",
            background:
                "linear-gradient(170deg, #2A0618 0%, #6E1840 55%, #C2416F 100%)",
        },
        {
            value: "fireworks",
            label: "Fireworks",
            background:
                "linear-gradient(180deg, #01020A 0%, #081032 70%, #1A1F4D 100%)",
        },
        {
            value: "stars",
            label: "Starry night",
            background:
                "linear-gradient(175deg, #03061F 0%, #121C55 60%, #2E2F7A 100%)",
        },
        {
            value: "snow",
            label: "Snow",
            background:
                "linear-gradient(180deg, #0B2340 0%, #245079 60%, #5F8FB8 100%)",
        },
    ];

export function lookOf(style: string) {
    return LOOKS.find((look) => look.value === style) ?? LOOKS[0];
}

const BRIGHT = [
    "#FF4F8B",
    "#FFC83D",
    "#4FD1FF",
    "#9B6BFF",
    "#5BE38A",
    "#FF8A3D",
];

/** A value that runs from 0 to 1 again and again, starting after `delay` milliseconds. */
function useLoop(duration: number, delay: number) {
    const [value] = useState(() => new Animated.Value(0));
    useEffect(() => {
        const loop = Animated.loop(
            Animated.timing(value, {
                toValue: 1,
                duration,
                easing: Easing.linear,
                useNativeDriver: true,
            }),
        );
        const timer = setTimeout(() => loop.start(), delay);
        return () => {
            clearTimeout(timer);
            loop.stop();
        };
    }, [value, duration, delay]);
    return value;
}

/** A list made once, so the pieces don't jump around on every render. */
function useOnce<T>(count: number, make: (i: number) => T): T[] {
    const [list] = useState(() =>
        Array.from({ length: count }, (_, i) => make(i)),
    );
    return list;
}

/** What moves behind the welcome for `style`. Classic has nothing extra. */
export function LookLayer({ style }: { style: string }) {
    const size = useWindowDimensions();
    return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {style === "celebration" && <Celebration {...size} />}
            {style === "hearts" && <Hearts {...size} />}
            {style === "fireworks" && <Fireworks {...size} />}
            {style === "stars" && <Stars {...size} />}
            {style === "snow" && <Snow {...size} />}
        </View>
    );
}

type Size = { width: number; height: number };

// --- Celebration: confetti falling and balloons floating up ---

function Celebration(size: Size) {
    const pieces = useOnce(42, (i) => ({
        x: Math.random(),
        color: BRIGHT[i % BRIGHT.length],
        wide: 6 + Math.random() * 6,
        tall: 10 + Math.random() * 8,
        duration: 2600 + Math.random() * 2200,
        delay: Math.random() * 2400,
        spin: Math.random() > 0.5 ? 1 : -1,
        sway: 14 + Math.random() * 24,
    }));
    const balloons = useOnce(6, (i) => ({
        x: (i + 0.5) / 6 + (Math.random() - 0.5) * 0.08,
        color: BRIGHT[(i * 2 + 1) % BRIGHT.length],
        size: 44 + Math.random() * 22,
        duration: 6500 + Math.random() * 3000,
        delay: i * 700 + Math.random() * 600,
    }));
    return (
        <>
            {balloons.map((b, i) => (
                <Balloon key={`b${i}`} {...b} {...size} />
            ))}
            {pieces.map((p, i) => (
                <Falling key={`c${i}`} {...p} {...size}>
                    <View
                        style={{
                            width: p.wide,
                            height: p.tall,
                            borderRadius: 2,
                            backgroundColor: p.color,
                        }}
                    />
                </Falling>
            ))}
        </>
    );
}

/** Something falling from the top to the bottom, swaying and spinning. */
function Falling(props: {
    x: number;
    duration: number;
    delay: number;
    spin: number;
    sway: number;
    width: number;
    height: number;
    children: React.ReactNode;
}) {
    const fall = useLoop(props.duration, props.delay);
    return (
        <Animated.View
            style={{
                position: "absolute",
                top: -30,
                left: props.x * props.width,
                transform: [
                    {
                        translateY: fall.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, props.height + 60],
                        }),
                    },
                    {
                        translateX: fall.interpolate({
                            inputRange: [0, 0.25, 0.5, 0.75, 1],
                            outputRange: [0, props.sway, 0, -props.sway, 0],
                        }),
                    },
                    {
                        rotate: fall.interpolate({
                            inputRange: [0, 1],
                            outputRange: ["0deg", `${props.spin * 720}deg`],
                        }),
                    },
                ],
            }}
        >
            {props.children}
        </Animated.View>
    );
}

/** Something rising from below the bottom to above the top, swaying a little. */
function Rising(props: {
    x: number;
    duration: number;
    delay: number;
    sway: number;
    tall: number;
    width: number;
    height: number;
    children: React.ReactNode;
}) {
    const rise = useLoop(props.duration, props.delay);
    return (
        <Animated.View
            style={{
                position: "absolute",
                top: props.height,
                left: props.x * props.width,
                alignItems: "center",
                transform: [
                    {
                        translateY: rise.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, -(props.height + props.tall + 80)],
                        }),
                    },
                    {
                        translateX: rise.interpolate({
                            inputRange: [0, 0.33, 0.66, 1],
                            outputRange: [0, props.sway, -props.sway, 0],
                        }),
                    },
                ],
            }}
        >
            {props.children}
        </Animated.View>
    );
}

function Balloon(props: {
    x: number;
    color: string;
    size: number;
    duration: number;
    delay: number;
    width: number;
    height: number;
}) {
    const tall = props.size * 1.2;
    return (
        <Rising
            {...props}
            x={props.x - props.size / 2 / props.width}
            sway={10}
            tall={tall + 50}
        >
            <View
                style={{
                    width: props.size,
                    height: tall,
                    borderRadius: props.size / 2,
                    backgroundColor: props.color,
                    opacity: 0.92,
                }}
            >
                <View
                    style={[
                        styles.shine,
                        { width: props.size * 0.18, height: tall * 0.3 },
                    ]}
                />
            </View>
            <View style={[styles.knot, { borderBottomColor: props.color }]} />
            <View style={styles.string} />
        </Rising>
    );
}

// --- Hearts: hearts floating up and gently pulsing ---

const HEART_COLORS = ["#FF5C8A", "#FF8FB1", "#FFD1DC", "#FF3B6B", "#FFFFFF"];

function Hearts(size: Size) {
    const hearts = useOnce(22, (i) => ({
        x: Math.random() * 0.92,
        color: HEART_COLORS[i % HEART_COLORS.length],
        font: 16 + Math.random() * 26,
        duration: 5000 + Math.random() * 4000,
        delay: Math.random() * 5000,
        sway: 10 + Math.random() * 20,
        opacity: 0.55 + Math.random() * 0.4,
    }));
    return (
        <>
            {hearts.map((h, i) => (
                <Rising key={i} {...h} tall={h.font} {...size}>
                    <Text
                        style={{
                            color: h.color,
                            fontSize: h.font,
                            opacity: h.opacity,
                        }}
                    >
                        ♥
                    </Text>
                </Rising>
            ))}
        </>
    );
}

// --- Fireworks: bursts of light popping across the sky ---

function Fireworks(size: Size) {
    const bursts = useOnce(6, (i) => ({
        x: 0.15 + Math.random() * 0.7,
        y: 0.08 + Math.random() * 0.45,
        color: BRIGHT[i % BRIGHT.length],
        reach: 60 + Math.random() * 50,
        duration: 2000 + Math.random() * 900,
        delay: i * 550 + Math.random() * 300,
    }));
    return (
        <>
            {bursts.map((b, i) => (
                <Burst key={i} {...b} {...size} />
            ))}
        </>
    );
}

const SPARKS = 16;

function Burst(props: {
    x: number;
    y: number;
    color: string;
    reach: number;
    duration: number;
    delay: number;
    width: number;
    height: number;
}) {
    const t = useLoop(props.duration, props.delay);
    // Each loop: a quick flash outward, then the sparks fade while drifting down.
    const out = t.interpolate({
        inputRange: [0, 0.35, 1],
        outputRange: [0, 0.9, 1],
    });
    const fade = t.interpolate({
        inputRange: [0, 0.05, 0.6, 1],
        outputRange: [0, 1, 0.7, 0],
    });
    const drop = t.interpolate({ inputRange: [0, 1], outputRange: [0, 24] });
    return (
        <View
            style={{
                position: "absolute",
                left: props.x * props.width,
                top: props.y * props.height,
            }}
        >
            {Array.from({ length: SPARKS }, (_, i) => {
                const angle = (i / SPARKS) * 2 * Math.PI;
                return (
                    <Animated.View
                        key={i}
                        style={[
                            styles.spark,
                            {
                                backgroundColor:
                                    i % 3 === 0 ? "#FFFFFF" : props.color,
                                boxShadow: `0 0 8px ${props.color}`,
                                opacity: fade,
                                transform: [
                                    {
                                        translateX: Animated.multiply(
                                            out,
                                            Math.cos(angle) * props.reach,
                                        ),
                                    },
                                    {
                                        translateY: Animated.add(
                                            Animated.multiply(
                                                out,
                                                Math.sin(angle) * props.reach,
                                            ),
                                            drop,
                                        ),
                                    },
                                ],
                            },
                        ]}
                    />
                );
            })}
        </View>
    );
}

// --- Starry night: twinkling stars and a shooting star now and then ---

function Stars(size: Size) {
    const stars = useOnce(60, () => ({
        x: Math.random(),
        y: Math.random(),
        dot: 1.5 + Math.random() * 2.5,
        duration: 1600 + Math.random() * 2600,
        delay: Math.random() * 2000,
    }));
    return (
        <>
            {stars.map((s, i) => (
                <Twinkle key={i} {...s} {...size} />
            ))}
            <ShootingStar {...size} delay={1200} />
            <ShootingStar {...size} delay={4800} />
        </>
    );
}

function Twinkle(props: {
    x: number;
    y: number;
    dot: number;
    duration: number;
    delay: number;
    width: number;
    height: number;
}) {
    const t = useLoop(props.duration, props.delay);
    return (
        <Animated.View
            style={{
                position: "absolute",
                left: props.x * props.width,
                top: props.y * props.height,
                width: props.dot,
                height: props.dot,
                borderRadius: props.dot,
                backgroundColor: "#FFFFFF",
                boxShadow: "0 0 6px #BFD4FF",
                opacity: t.interpolate({
                    inputRange: [0, 0.5, 1],
                    outputRange: [0.2, 1, 0.2],
                }),
            }}
        />
    );
}

function ShootingStar(props: Size & { delay: number }) {
    const t = useLoop(7000, props.delay);
    // Crosses the sky in the first eighth of each loop, then waits.
    const go = t.interpolate({
        inputRange: [0, 0.12, 1],
        outputRange: [0, 1, 1],
    });
    return (
        <Animated.View
            style={[
                styles.shooting,
                {
                    top: props.height * 0.12,
                    left: props.width * 0.1,
                    opacity: t.interpolate({
                        inputRange: [0, 0.02, 0.1, 0.12, 1],
                        outputRange: [0, 1, 1, 0, 0],
                    }),
                    transform: [
                        {
                            translateX: Animated.multiply(
                                go,
                                props.width * 0.7,
                            ),
                        },
                        {
                            translateY: Animated.multiply(
                                go,
                                props.height * 0.25,
                            ),
                        },
                        { rotate: "20deg" },
                    ],
                },
            ]}
        />
    );
}

// --- Snow: flakes drifting down ---

function Snow(size: Size) {
    const flakes = useOnce(50, () => ({
        x: Math.random(),
        font: 8 + Math.random() * 16,
        duration: 5500 + Math.random() * 4500,
        delay: Math.random() * 6000,
        spin: Math.random() > 0.5 ? 0.25 : -0.25,
        sway: 10 + Math.random() * 30,
        opacity: 0.5 + Math.random() * 0.5,
    }));
    return (
        <>
            {flakes.map((f, i) => (
                <Falling key={i} {...f} {...size}>
                    <Text
                        style={{
                            color: "#FFFFFF",
                            fontSize: f.font,
                            opacity: f.opacity,
                        }}
                    >
                        {"❄︎"}
                    </Text>
                </Falling>
            ))}
        </>
    );
}

const styles = StyleSheet.create({
    shine: {
        position: "absolute",
        top: "16%",
        left: "22%",
        borderRadius: 20,
        backgroundColor: "#FFFFFF55",
    },
    knot: {
        width: 0,
        height: 0,
        borderLeftWidth: 5,
        borderRightWidth: 5,
        borderBottomWidth: 7,
        borderLeftColor: "transparent",
        borderRightColor: "transparent",
    },
    string: { width: 1.5, height: 46, backgroundColor: "#FFFFFF66" },
    spark: { position: "absolute", width: 4, height: 4, borderRadius: 2 },
    shooting: {
        position: "absolute",
        width: 90,
        height: 2,
        borderRadius: 1,
        backgroundColor: "#FFFFFF",
        boxShadow: "0 0 8px #FFFFFF",
    },
});
