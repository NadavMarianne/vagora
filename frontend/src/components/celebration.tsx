// The "celebration" look for a code's welcome moment (decision 0032): confetti keeps falling and
// balloons float up behind everything, until the person taps to continue.
import { useEffect, useState } from "react";
import {
    Animated,
    Easing,
    StyleSheet,
    useWindowDimensions,
    View,
} from "react-native";

const COLORS = [
    "#FF4F8B",
    "#FFC83D",
    "#4FD1FF",
    "#9B6BFF",
    "#5BE38A",
    "#FF8A3D",
];
const CONFETTI = 42;
const BALLOONS = 6;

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

export function Celebration() {
    const { width, height } = useWindowDimensions();
    const [pieces] = useState(() =>
        Array.from({ length: CONFETTI }, (_, i) => ({
            x: Math.random(),
            color: COLORS[i % COLORS.length],
            wide: 6 + Math.random() * 6,
            tall: 10 + Math.random() * 8,
            duration: 2600 + Math.random() * 2200,
            delay: Math.random() * 2400,
            spin: Math.random() > 0.5 ? 1 : -1,
            sway: 14 + Math.random() * 24,
        })),
    );
    const [balloons] = useState(() =>
        Array.from({ length: BALLOONS }, (_, i) => ({
            x: (i + 0.5) / BALLOONS + (Math.random() - 0.5) * 0.08,
            color: COLORS[(i * 2 + 1) % COLORS.length],
            size: 44 + Math.random() * 22,
            duration: 6500 + Math.random() * 3000,
            delay: i * 700 + Math.random() * 600,
        })),
    );
    return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
            {balloons.map((balloon, i) => (
                <Balloon
                    key={`b${i}`}
                    {...balloon}
                    width={width}
                    height={height}
                />
            ))}
            {pieces.map((piece, i) => (
                <Piece key={`c${i}`} {...piece} width={width} height={height} />
            ))}
        </View>
    );
}

function Piece(props: {
    x: number;
    color: string;
    wide: number;
    tall: number;
    duration: number;
    delay: number;
    spin: number;
    sway: number;
    width: number;
    height: number;
}) {
    const fall = useLoop(props.duration, props.delay);
    return (
        <Animated.View
            style={{
                position: "absolute",
                top: -30,
                left: props.x * props.width,
                width: props.wide,
                height: props.tall,
                borderRadius: 2,
                backgroundColor: props.color,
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
        />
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
    const rise = useLoop(props.duration, props.delay);
    const tall = props.size * 1.2;
    return (
        <Animated.View
            style={{
                position: "absolute",
                top: props.height,
                left: props.x * props.width - props.size / 2,
                alignItems: "center",
                opacity: 0.9,
                transform: [
                    {
                        translateY: rise.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, -(props.height + tall + 80)],
                        }),
                    },
                    {
                        translateX: rise.interpolate({
                            inputRange: [0, 0.33, 0.66, 1],
                            outputRange: [0, 10, -10, 0],
                        }),
                    },
                ],
            }}
        >
            <View
                style={{
                    width: props.size,
                    height: tall,
                    borderRadius: props.size / 2,
                    backgroundColor: props.color,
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
        </Animated.View>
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
});
