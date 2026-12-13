import React, { useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  Easing,
  SharedValue,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { radius } from "../../constants/theme";
import { scale } from "../../utils/styling";
import type { BubbleSpec, FireflySpec } from "./splashData";

/** Floating translucent bubble with subtle golden rim and specular crescent. */
export const GlassBubble = ({
  size,
  leftPct,
  bottomPct,
  delayMs,
  durationMs,
  driftY,
  swayX,
  tint,
  borderTint,
}: BubbleSpec) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(1, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    return () => {
      cancelAnimation(progress);
    };
  }, [delayMs, durationMs, progress]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [10, driftY]) },
      { translateX: interpolate(progress.value, [0, 0.5, 1], [-swayX, swayX, -swayX * 0.4]) },
      { scale: interpolate(progress.value, [0, 0.5, 1], [0.9, 1.08, 0.94]) },
    ],
    opacity: interpolate(progress.value, [0, 0.5, 1], [0.32, 0.85, 0.42]),
  }));

  const scaledSize = scale(size);
  const highlightSize = Math.max(4, scaledSize * 0.24);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: leftPct,
          bottom: bottomPct,
          width: scaledSize,
          height: scaledSize,
          borderRadius: radius.full,
          backgroundColor: tint,
          borderWidth: 1,
          borderColor: borderTint,
          overflow: "hidden",
        },
        animStyle,
      ]}
    >
      <View
        style={{
          position: "absolute",
          top: scaledSize * 0.16,
          left: scaledSize * 0.18,
          width: highlightSize,
          height: highlightSize * 0.62,
          borderRadius: radius.full,
          backgroundColor: "rgba(255, 252, 232, 0.42)",
          transform: [{ rotate: "-26deg" }],
        }}
      />
    </Animated.View>
  );
};

/** Ambient twinkling golden firefly dust particle. */
export const FireflyDust = ({
  size,
  leftPct,
  topPct,
  delayMs,
  durationMs,
  driftY,
  color,
}: FireflySpec) => {
  const twinkle = useSharedValue(0);

  useEffect(() => {
    twinkle.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(1, { duration: durationMs, easing: Easing.inOut(Easing.sin) }),
        -1,
        true
      )
    );
    return () => {
      cancelAnimation(twinkle);
    };
  }, [delayMs, durationMs, twinkle]);

  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(twinkle.value, [0, 1], [0, driftY]) },
      { scale: interpolate(twinkle.value, [0, 0.5, 1], [0.4, 1.35, 0.5]) },
    ],
    opacity: interpolate(twinkle.value, [0, 0.5, 1], [0.15, 0.95, 0.2]),
  }));

  const dotSize = scale(size);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          left: leftPct,
          top: topPct,
          width: dotSize,
          height: dotSize,
          borderRadius: radius.full,
          backgroundColor: color,
          shadowColor: color,
          shadowOffset: { width: 0, height: 0 },
          shadowOpacity: 0.9,
          shadowRadius: 6,
        },
        style,
      ]}
    />
  );
};

/** Expanding radar/sonar ring around hero emblem. */
export const SonarRing = ({
  size,
  delayMs,
  durationMs,
  maxScale,
  borderColor,
}: {
  size: number;
  delayMs: number;
  durationMs: number;
  maxScale: number;
  borderColor: string;
}) => {
  const pulse = useSharedValue(0);

  useEffect(() => {
    pulse.value = withDelay(
      delayMs,
      withRepeat(
        withTiming(1, { duration: durationMs, easing: Easing.out(Easing.cubic) }),
        -1,
        false
      )
    );
    return () => {
      cancelAnimation(pulse);
    };
  }, [delayMs, durationMs, pulse]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(pulse.value, [0, 1], [0.88, maxScale]) }],
    opacity: interpolate(pulse.value, [0, 0.22, 1], [0, 0.65, 0]),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        {
          position: "absolute",
          width: scale(size),
          height: scale(size),
          borderRadius: radius.full,
          borderWidth: 1.5,
          borderColor,
        },
        ringStyle,
      ]}
    />
  );
};

/** Animated 3-bar mini equalizer indicating active live engine telemetry. */
export const SignalEqualizer = ({ activeColor = "#FACC15" }: { activeColor?: string }) => {
  const b1 = useSharedValue(0.35);
  const b2 = useSharedValue(0.85);
  const b3 = useSharedValue(0.5);

  useEffect(() => {
    b1.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 360, easing: Easing.inOut(Easing.quad) }),
        withTiming(0.28, { duration: 420, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      false
    );
    b2.value = withDelay(
      140,
      withRepeat(
        withSequence(
          withTiming(0.3, { duration: 320, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 380, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        false
      )
    );
    b3.value = withDelay(
      260,
      withRepeat(
        withSequence(
          withTiming(0.95, { duration: 400, easing: Easing.inOut(Easing.quad) }),
          withTiming(0.32, { duration: 350, easing: Easing.inOut(Easing.quad) })
        ),
        -1,
        false
      )
    );
    return () => {
      cancelAnimation(b1);
      cancelAnimation(b2);
      cancelAnimation(b3);
    };
  }, [b1, b2, b3]);

  const s1 = useAnimatedStyle(() => ({
    transform: [{ scaleY: b1.value }],
  }));
  const s2 = useAnimatedStyle(() => ({
    transform: [{ scaleY: b2.value }],
  }));
  const s3 = useAnimatedStyle(() => ({
    transform: [{ scaleY: b3.value }],
  }));

  return (
    <View style={styles.eqRow}>
      <Animated.View style={[styles.eqBar, { backgroundColor: activeColor }, s1]} />
      <Animated.View style={[styles.eqBar, { backgroundColor: activeColor }, s2]} />
      <Animated.View style={[styles.eqBar, { backgroundColor: activeColor }, s3]} />
    </View>
  );
};

export interface PopBurstItem {
  id: number;
  x: number;
  y: number;
  color: string;
  label: string;
}

const BURST_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/** Radial spark explosion + floating score label spawned at tap coordinates. */
export const TapBurstEffect = ({ item }: { item: PopBurstItem }) => {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.value = withTiming(1, {
      duration: 680,
      easing: Easing.out(Easing.cubic),
    });
    return () => {
      cancelAnimation(progress);
    };
  }, [progress]);

  const ringStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(progress.value, [0, 1], [0.4, 2.5]) }],
    opacity: interpolate(progress.value, [0, 0.2, 1], [0.95, 0.65, 0]),
  }));

  const labelStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(progress.value, [0, 1], [0, -scale(42)]) },
      { scale: interpolate(progress.value, [0, 0.25, 1], [0.6, 1.15, 0.92]) },
    ],
    opacity: interpolate(progress.value, [0, 0.15, 0.75, 1], [0, 1, 0.9, 0]),
  }));

  return (
    <View
      pointerEvents="none"
      style={[
        styles.burstRoot,
        {
          left: Number.isFinite(item.x) ? item.x : 0,
          top: Number.isFinite(item.y) ? item.y : 0,
        },
      ]}
    >
      <Animated.View
        style={[
          styles.burstRing,
          { borderColor: item.color },
          ringStyle,
        ]}
      />
      {BURST_ANGLES.map((deg) => (
        <BurstSpark key={deg} angleDeg={deg} progress={progress} color={item.color} />
      ))}
      <Animated.View style={[styles.floatingLabelWrap, labelStyle]}>
        <Text style={[styles.floatingLabel, { color: item.color }]}>{item.label}</Text>
      </Animated.View>
    </View>
  );
};

const BurstSpark = ({
  angleDeg,
  progress,
  color,
}: {
  angleDeg: number;
  progress: SharedValue<number>;
  color: string;
}) => {
  const rad = (angleDeg * Math.PI) / 180;
  const dist = scale(38);
  const dx = Math.cos(rad) * dist;
  const dy = Math.sin(rad) * dist;

  const sparkStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(progress.value, [0, 1], [0, dx]) },
      { translateY: interpolate(progress.value, [0, 1], [0, dy]) },
      { scale: interpolate(progress.value, [0, 0.3, 1], [1.2, 1, 0.2]) },
    ],
    opacity: interpolate(progress.value, [0, 0.7, 1], [1, 0.7, 0]),
  }));

  return (
    <Animated.View
      style={[
        styles.sparkDot,
        { backgroundColor: color, shadowColor: color },
        sparkStyle,
      ]}
    />
  );
};

const styles = StyleSheet.create({
  eqRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2.5,
    height: scale(11),
  },
  eqBar: {
    width: 2.5,
    height: scale(11),
    borderRadius: 2,
  },
  burstRoot: {
    position: "absolute",
    width: 0,
    height: 0,
    alignItems: "center",
    justifyContent: "center",
    zIndex: 40,
  },
  burstRing: {
    position: "absolute",
    width: scale(30),
    height: scale(30),
    borderRadius: radius.full,
    borderWidth: 2,
  },
  sparkDot: {
    position: "absolute",
    width: scale(6),
    height: scale(6),
    borderRadius: radius.full,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 5,
  },
  floatingLabelWrap: {
    position: "absolute",
    minWidth: scale(64),
    alignItems: "center",
  },
  floatingLabel: {
    fontSize: scale(13),
    fontWeight: "900",
    letterSpacing: 0.3,
    textShadowColor: "rgba(0, 0, 0, 0.85)",
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
});
