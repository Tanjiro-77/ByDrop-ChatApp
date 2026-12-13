import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  GestureResponderEvent,
  Image,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import Animated, {
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import Svg, { Circle, Defs, RadialGradient, Stop } from "react-native-svg";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Icons from "phosphor-react-native";
import { colors, radius } from "../constants/theme";
import { scale, verticalScale } from "../utils/styling";
import { hapticTap } from "../utils/haptics";
import {
  forceBypassWarmup,
  getWarmupSnapshot,
  startServerWarmup,
  subscribeWarmupState,
  WarmupSnapshot,
} from "../utils/serverWarmup";
import {
  FIREFLY_SPECS,
  GLASS_BUBBLES,
  INSIDER_TIPS,
  ORB_RARITIES,
  OrbRarity,
  TAP_REACTIONS,
} from "../components/splash/splashData";
import {
  FireflyDust,
  GlassBubble,
  PopBurstItem,
  SignalEqualizer,
  SonarRing,
  TapBurstEffect,
} from "../components/splash/SplashParticles";
import {
  DropOrbState,
  InteractiveDropOrb,
} from "../components/splash/InteractiveDropOrb";

const BEST_SCORE_KEY = "@bydrop_splash_best_score_v1";
const TIP_ROTATION_MS = 4500;
const COMBO_WINDOW_MS = 2100;

const TIP_ICON_MAP = {
  Lightning: Icons.Lightning,
  BellSlash: Icons.BellSlash,
  LockKey: Icons.LockKey,
  Waveform: Icons.Waveform,
  Sparkle: Icons.Sparkle,
  Drop: Icons.Drop,
} as const;

const MICRO_BADGE_MODES = ["dots", "chat", "call", "bolt", "flame", "drop"] as const;

function pickRandomRarity(): OrbRarity {
  const r = Math.random();
  if (r < 0.14) return "hyper";
  if (r < 0.42) return "ember";
  return "honey";
}

function buildOrbSlots(width: number, height: number, topInset: number) {
  const safeTop = Math.max(topInset + verticalScale(58), verticalScale(94));
  const orbPad = scale(48);
  const leftX = Math.max(scale(14), width * 0.045);
  const rightX = Math.min(width - orbPad - scale(14), width * 0.81);

  return [
    { x: leftX, y: safeTop + verticalScale(6) },
    { x: rightX, y: safeTop + verticalScale(12) },
    { x: leftX + scale(6), y: height * 0.34 },
    { x: rightX - scale(6), y: height * 0.33 },
    { x: leftX, y: height * 0.54 },
    { x: rightX, y: height * 0.53 },
  ];
}

/** Staggered three-dot live activity indicator bouncing in sequence. */
const TypingWaveDot = ({ delayMs }: { delayMs: number }) => {
  const lift = useSharedValue(0);

  useEffect(() => {
    lift.value = withDelay(
      delayMs,
      withRepeat(
        withSequence(
          withTiming(1, { duration: 360, easing: Easing.out(Easing.quad) }),
          withTiming(0, { duration: 420, easing: Easing.in(Easing.quad) }),
          withDelay(420, withTiming(0, { duration: 1 }))
        ),
        -1,
        false
      )
    );
    return () => {
      cancelAnimation(lift);
    };
  }, [delayMs, lift]);

  const dotStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(lift.value, [0, 1], [0, -3.5]) },
      { scale: interpolate(lift.value, [0, 1], [0.88, 1.18]) },
    ],
    opacity: interpolate(lift.value, [0, 1], [0.45, 1]),
  }));

  return <Animated.View style={[styles.microTypingDot, dotStyle]} />;
};

const SplashScreen = () => {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();

  const [warmup, setWarmup] = useState<WarmupSnapshot>(() => getWarmupSnapshot());
  const [score, setScore] = useState(0);
  const [bestScore, setBestScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [tipIndex, setTipIndex] = useState(0);
  const [reactionText, setReactionText] = useState<string | null>(null);
  const [microModeIdx, setMicroModeIdx] = useState(0);
  const [bursts, setBursts] = useState<PopBurstItem[]>([]);
  const [orbs, setOrbs] = useState<DropOrbState[]>(() => {
    const slots = buildOrbSlots(width, height, insets.top);
    const initialRarities: OrbRarity[] = ["honey", "ember", "honey", "hyper", "ember"];
    return [0, 1, 2, 3, 4].map((idx) => ({
      id: idx,
      x: slots[idx].x,
      y: slots[idx].y,
      rarity: initialRarities[idx],
      generation: 0,
      delayMs: 180 + idx * 110,
    }));
  });

  const emblemCenterRef = useRef<{ x: number; y: number }>({
    x: width / 2,
    y: height * 0.32,
  });
  const centerStagePosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const emblemLocalPosRef = useRef<{ x: number; y: number }>({ x: width / 2, y: height * 0.25 });
  const scoreRef = useRef(0);
  const bestScoreRef = useRef(0);
  const comboRef = useRef(0);
  const burstIdRef = useRef(1);
  const comboTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reactionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const readyHapticFiredRef = useRef(false);
  const cleanupTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const [tipCardWidth, setTipCardWidth] = useState(() =>
    Math.min(scale(328), width - scale(36))
  );

  const auraBreath = useSharedValue(0);
  const orbitOuter = useSharedValue(0);
  const orbitInner = useSharedValue(360);
  const shimmerProgress = useSharedValue(0);
  const logoSheen = useSharedValue(0);
  const emblemFloat = useSharedValue(0);
  const emblemTapScale = useSharedValue(1);
  const tapRipple = useSharedValue(0);
  const dotPulse = useSharedValue(0);
  const warmupProgress = useSharedValue(0.08);
  const tipProgress = useSharedValue(0);
  const tipCardScale = useSharedValue(1);
  const scoreBump = useSharedValue(1);

  const registerTimeout = useCallback((fn: () => void, ms: number) => {
    const t = setTimeout(() => {
      cleanupTimersRef.current.delete(t);
      fn();
    }, ms);
    cleanupTimersRef.current.add(t);
    return t;
  }, []);

  useEffect(() => {
    startServerWarmup();
    return subscribeWarmupState(setWarmup);
  }, []);

  useEffect(() => {
    let mounted = true;
    AsyncStorage.getItem(BEST_SCORE_KEY)
      .then((val) => {
        if (!mounted || !val) return;
        const parsed = parseInt(val, 10);
        if (!Number.isNaN(parsed) && parsed > 0) {
          bestScoreRef.current = parsed;
          setBestScore(parsed);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    const timers = cleanupTimersRef.current;
    return () => {
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);
      if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  useEffect(() => {
    auraBreath.value = withRepeat(
      withTiming(1, { duration: 2800, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );

    orbitOuter.value = withRepeat(
      withTiming(360, { duration: 11000, easing: Easing.linear }),
      -1,
      false
    );

    orbitInner.value = withRepeat(
      withTiming(0, { duration: 15000, easing: Easing.linear }),
      -1,
      false
    );

    shimmerProgress.value = withRepeat(
      withTiming(1, { duration: 1450, easing: Easing.inOut(Easing.quad) }),
      -1,
      false
    );

    logoSheen.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.cubic) }),
        withDelay(1700, withTiming(0, { duration: 1 }))
      ),
      -1,
      false
    );

    emblemFloat.value = withRepeat(
      withTiming(1, { duration: 2300, easing: Easing.inOut(Easing.sin) }),
      -1,
      true
    );

    dotPulse.value = withRepeat(
      withTiming(1, { duration: 920, easing: Easing.inOut(Easing.ease) }),
      -1,
      true
    );

    return () => {
      cancelAnimation(auraBreath);
      cancelAnimation(orbitOuter);
      cancelAnimation(orbitInner);
      cancelAnimation(shimmerProgress);
      cancelAnimation(logoSheen);
      cancelAnimation(emblemFloat);
      cancelAnimation(dotPulse);
      cancelAnimation(emblemTapScale);
      cancelAnimation(tapRipple);
      cancelAnimation(warmupProgress);
      cancelAnimation(tipProgress);
      cancelAnimation(tipCardScale);
      cancelAnimation(scoreBump);
    };
  }, [
    auraBreath,
    dotPulse,
    emblemFloat,
    emblemTapScale,
    logoSheen,
    orbitInner,
    orbitOuter,
    scoreBump,
    shimmerProgress,
    tapRipple,
    tipCardScale,
    tipProgress,
    warmupProgress,
  ]);

  // Auto-cycle Insider Tips with animated hairline progress
  useEffect(() => {
    tipProgress.value = 0;
    tipProgress.value = withTiming(1, {
      duration: TIP_ROTATION_MS,
      easing: Easing.linear,
    });
    const timer = setTimeout(() => {
      setTipIndex((prev) => (prev + 1) % INSIDER_TIPS.length);
    }, TIP_ROTATION_MS);
    return () => clearTimeout(timer);
  }, [tipIndex, tipProgress]);

  useEffect(() => {
    if (warmup.serverResponded || warmup.status !== "warming") {
      warmupProgress.value = withTiming(1, {
        duration: 340,
        easing: Easing.out(Easing.cubic),
      });
      if (!readyHapticFiredRef.current && warmup.serverResponded) {
        readyHapticFiredRef.current = true;
        hapticTap("success");
      }
      return;
    }

    warmupProgress.value = withTiming(0.94, {
      duration: 40000,
      easing: Easing.out(Easing.cubic),
    });
  }, [warmup.serverResponded, warmup.status, warmupProgress]);

  const spawnBurst = useCallback(
    (x: number, y: number, color: string, label: string) => {
      const safeX = Number.isFinite(x) ? x : emblemCenterRef.current.x;
      const safeY = Number.isFinite(y) ? y : emblemCenterRef.current.y;
      const id = burstIdRef.current++;
      setBursts((prev) => [...prev.slice(-8), { id, x: safeX, y: safeY, color, label }]);
      registerTimeout(() => {
        setBursts((prev) => prev.filter((item) => item.id !== id));
      }, 760);
    },
    [registerTimeout]
  );

  useEffect(() => {
    if (score === 0) return;
    scoreBump.value = withSequence(
      withSpring(1.16, { damping: 9, stiffness: 320 }),
      withSpring(1, { damping: 12, stiffness: 220 })
    );
  }, [score, scoreBump]);

  const registerScoreHit = useCallback(
    (basePoints: number, customReaction?: string) => {
      if (comboTimerRef.current) clearTimeout(comboTimerRef.current);

      const nextCombo = Math.min(5, comboRef.current + 1);
      comboRef.current = nextCombo;
      setCombo(nextCombo);

      const earned = basePoints * (nextCombo >= 3 ? 2 : 1);
      const nextScore = scoreRef.current + earned;
      scoreRef.current = nextScore;
      setScore(nextScore);

      if (nextScore > bestScoreRef.current) {
        bestScoreRef.current = nextScore;
        setBestScore(nextScore);
        AsyncStorage.setItem(BEST_SCORE_KEY, String(nextScore)).catch(() => {});
      }

      if (nextCombo > 0 && nextCombo % 5 === 0) {
        hapticTap("celebration");
      }

      comboTimerRef.current = setTimeout(() => {
        comboRef.current = 0;
        setCombo(0);
      }, COMBO_WINDOW_MS);

      if (customReaction) {
        setReactionText(customReaction);
        if (reactionTimerRef.current) clearTimeout(reactionTimerRef.current);
        reactionTimerRef.current = setTimeout(() => {
          setReactionText(null);
        }, 1250);
      }
    },
    []
  );

  const handleOrbPop = useCallback(
    (orb: DropOrbState, tapX: number, tapY: number) => {
      const cfg = ORB_RARITIES[orb.rarity];
      hapticTap(orb.rarity === "hyper" ? "heavy" : "light");

      const multiplierBonus = combo >= 3 ? 2 : 1;
      const shownPoints = cfg.points * multiplierBonus;
      const label =
        orb.rarity === "hyper"
          ? `+${shownPoints} ⚡`
          : orb.rarity === "ember"
          ? `+${shownPoints} 🔥`
          : `+${shownPoints}`;

      spawnBurst(tapX, tapY, cfg.coreColor, label);
      registerScoreHit(
        cfg.points,
        orb.rarity === "hyper" ? "Hyper Drop! ⚡" : undefined
      );

      const slots = buildOrbSlots(width, height, insets.top);
      setOrbs((prev) =>
        prev.map((item) => {
          if (item.id !== orb.id) return item;
          const slotIdx = Math.floor(Math.random() * slots.length);
          const slot = slots[slotIdx];
          const jitterX = (Math.random() - 0.5) * scale(16);
          const jitterY = (Math.random() - 0.5) * verticalScale(26);
          return {
            ...item,
            x: Math.max(scale(10), Math.min(width - scale(56), slot.x + jitterX)),
            y: Math.max(insets.top + verticalScale(60), slot.y + jitterY),
            rarity: pickRandomRarity(),
            generation: item.generation + 1,
          };
        })
      );
    },
    [combo, height, insets.top, registerScoreHit, spawnBurst, width]
  );

  const handleEmblemTap = (e: GestureResponderEvent) => {
    hapticTap("medium");
    emblemTapScale.value = withSequence(
      withSpring(0.87, { damping: 9, stiffness: 320 }),
      withSpring(1.09, { damping: 9, stiffness: 250 }),
      withSpring(1, { damping: 12, stiffness: 210 })
    );
    tapRipple.value = 0;
    tapRipple.value = withTiming(1, {
      duration: 720,
      easing: Easing.out(Easing.cubic),
    });

    const nextMode = (microModeIdx + 1) % MICRO_BADGE_MODES.length;
    setMicroModeIdx(nextMode);

    const rawX = e?.nativeEvent?.pageX;
    const rawY = e?.nativeEvent?.pageY;
    const tapX =
      typeof rawX === "number" && Number.isFinite(rawX) && rawX > 0
        ? rawX
        : emblemCenterRef.current.x;
    const tapY =
      typeof rawY === "number" && Number.isFinite(rawY) && rawY > 0
        ? rawY
        : emblemCenterRef.current.y;

    const reaction = TAP_REACTIONS[Math.floor(Math.random() * TAP_REACTIONS.length)];
    spawnBurst(tapX, tapY, "#FDE047", "+1 ⚡");
    registerScoreHit(1, reaction);
  };

  const handleNextTip = () => {
    hapticTap("light");
    tipCardScale.value = withSequence(
      withSpring(0.96, { damping: 12, stiffness: 320 }),
      withSpring(1, { damping: 12, stiffness: 240 })
    );
    setTipIndex((prev) => (prev + 1) % INSIDER_TIPS.length);
  };

  const auraAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(auraBreath.value, [0, 1], [0.92, 1.15]) }],
    opacity: interpolate(auraBreath.value, [0, 1], [0.68, 1]),
  }));

  const orbitOuterStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitOuter.value}deg` }],
  }));

  const orbitInnerStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${orbitInner.value}deg` }],
  }));

  const emblemAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: interpolate(emblemFloat.value, [0, 1], [4, -6]) },
      {
        scale:
          interpolate(emblemFloat.value, [0, 1], [0.99, 1.03]) *
          emblemTapScale.value,
      },
    ],
  }));

  const tapRippleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(tapRipple.value, [0, 1], [0.85, 2.15]) }],
    opacity:
      tapRipple.value === 0
        ? 0
        : interpolate(tapRipple.value, [0, 0.18, 1], [0, 0.82, 0]),
  }));

  const sheenSpan = scale(150);

  const sheenAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: interpolate(logoSheen.value, [0, 1], [-sheenSpan, sheenSpan]) },
      { rotate: "24deg" },
    ],
    opacity: interpolate(logoSheen.value, [0, 0.5, 1], [0, 0.36, 0]),
  }));

  const dotAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: interpolate(dotPulse.value, [0, 1], [0.85, 1.28]) }],
    opacity: interpolate(dotPulse.value, [0, 1], [0.65, 1]),
  }));

  const scoreHudStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scoreBump.value }],
  }));

  const tipCardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: tipCardScale.value }],
  }));

  const tipHairlineStyle = useAnimatedStyle(() => ({
    width: tipProgress.value * tipCardWidth,
  }));

  const trackWidth = Math.min(scale(250), width * 0.68);
  const indicatorWidth = scale(76);
  const shimmerEndX = trackWidth + scale(12);

  const fillBarStyle = useAnimatedStyle(() => ({
    width: warmupProgress.value * trackWidth,
  }));

  const shimmerBarStyle = useAnimatedStyle(() => ({
    transform: [
      {
        translateX: interpolate(
          shimmerProgress.value,
          [0, 1],
          [-indicatorWidth, shimmerEndX]
        ),
      },
    ],
  }));

  const isCompactHeight = height < 690;
  const heroOrbSize = Math.min(scale(isCompactHeight ? 270 : 310), width * 0.84);
  const isReady = warmup.serverResponded || warmup.status === "ready";
  const elapsedSecs = Math.max(1, Math.floor((warmup.elapsedMs || 0) / 1000));
  const progressPct = isReady
    ? 100
    : Math.min(96, Math.max(12, Math.round(12 + (elapsedSecs / 36) * 84)));

  const statusText = useMemo(() => {
    if (isReady) return "Channel locked & ready!";
    if (warmup.status === "bypassed") return "Continuing into Bydrop...";
    if (elapsedSecs < 3) return "Igniting Bydrop engine...";
    if (elapsedSecs < 6) return "Waking cloud instance...";
    if (elapsedSecs < 13) return `Syncing sockets & E2EE · ${elapsedSecs}s`;
    if (elapsedSecs < 22) return `Warming HD voice relay · ${elapsedSecs}s`;
    return `Finishing cold boot · ${elapsedSecs}s`;
  }, [elapsedSecs, isReady, warmup.status]);

  const currentTip = INSIDER_TIPS[tipIndex];
  const TipIcon = TIP_ICON_MAP[currentTip.icon];
  const microMode = MICRO_BADGE_MODES[microModeIdx];

  return (
    <View style={styles.container}>
      <StatusBar
        barStyle="light-content"
        backgroundColor="transparent"
        translucent
      />

      {/* Rich Obsidian + Warm Amber Mesh Gradient */}
      <LinearGradient
        colors={["#070605", "#120E09", "#1E160D", "#090807"]}
        locations={[0, 0.34, 0.72, 1]}
        style={StyleSheet.absoluteFill}
      />

      {/* Subtle Warm Top-Right & Bottom-Left Radial Washes */}
      <LinearGradient
        colors={["rgba(250, 204, 21, 0.18)", "rgba(245, 158, 11, 0.06)", "transparent"]}
        start={{ x: 0.85, y: 0 }}
        end={{ x: 0.25, y: 0.7 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      <LinearGradient
        colors={["transparent", "rgba(234, 88, 12, 0.08)", "rgba(250, 204, 21, 0.09)"]}
        start={{ x: 0.8, y: 0.3 }}
        end={{ x: 0.1, y: 1 }}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />

      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Image
          source={require("../assets/images/bgPattern.png")}
          style={styles.patternOverlay}
          resizeMode="cover"
        />
      </View>

      {/* Ambient Specular Glass Bubbles & Twinkling Firefly Sparks */}
      {GLASS_BUBBLES.map((b, i) => (
        <GlassBubble key={`bubble-${i}`} {...b} />
      ))}
      {FIREFLY_SPECS.map((f, i) => (
        <FireflyDust key={`firefly-${i}`} {...f} />
      ))}

      {/* Top HUD: Live Engine Pulse + Interactive Drop Catcher Scoreboard */}
      <Animated.View
        entering={FadeInDown.duration(360)}
        style={[
          styles.topHudRow,
          { paddingTop: Math.max(insets.top + verticalScale(8), verticalScale(18)) },
        ]}
      >
        <View style={[styles.hudPill, isReady && styles.hudPillReady]}>
          <SignalEqualizer activeColor={isReady ? "#22c55e" : "#FACC15"} />
          <Text style={styles.hudEngineText}>
            {isReady ? "LIVE · READY" : "BYDROP ENGINE"}
          </Text>
        </View>

        <Animated.View style={scoreHudStyle}>
          <View
            style={[
              styles.scoreHudPill,
              score > 0 && styles.scoreHudPillActive,
            ]}
          >
            <Icons.Drop
              size={scale(13)}
              color={score > 0 ? "#FDE047" : "rgba(255,255,255,0.6)"}
              weight="fill"
            />
            <Text style={styles.scoreHudText}>{score}</Text>
            {combo >= 2 && (
              <View style={styles.comboBadge}>
                <Text style={styles.comboText}>x{combo}🔥</Text>
              </View>
            )}
            {bestScore > 0 && (
              <Text style={styles.bestHudText}>BEST {bestScore}</Text>
            )}
          </View>
        </Animated.View>
      </Animated.View>

      {/* Interactive Poppable Energy Drops */}
      {orbs.map((orb) => (
        <InteractiveDropOrb key={orb.id} orb={orb} onPop={handleOrbPop} />
      ))}

      {/* Main Kinetic Stage */}
      <View
        style={styles.centerStage}
        onLayout={(e) => {
          const { x, y } = e.nativeEvent.layout;
          centerStagePosRef.current = { x, y };
          emblemCenterRef.current = {
            x: x + emblemLocalPosRef.current.x,
            y: y + emblemLocalPosRef.current.y,
          };
        }}
      >
        <View
          onLayout={(e) => {
            const { x, y, width: w, height: h } = e.nativeEvent.layout;
            const localCenter = { x: x + w / 2, y: y + h / 2 };
            emblemLocalPosRef.current = localCenter;
            emblemCenterRef.current = {
              x: centerStagePosRef.current.x + localCenter.x,
              y: centerStagePosRef.current.y + localCenter.y,
            };
          }}
          style={[
            styles.emblemStage,
            isCompactHeight && { width: scale(190), height: scale(190) },
          ]}
        >
          {/* Floating Tap Micro-Reaction Pill */}
          {reactionText && (
            <View
              pointerEvents="none"
              style={styles.reactionPill}
            >
              <Text style={styles.reactionText}>{reactionText}</Text>
            </View>
          )}

          {/* Warm Honey Gold SVG Radial Nebula */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.svgAuraWrapper,
              { width: heroOrbSize, height: heroOrbSize },
              auraAnimatedStyle,
            ]}
          >
            <Svg width="100%" height="100%" viewBox="0 0 320 320">
              <Defs>
                <RadialGradient id="honeyAura" cx="50%" cy="50%" r="50%">
                  <Stop offset="0%" stopColor="#FACC15" stopOpacity="0.5" />
                  <Stop offset="38%" stopColor="#F59E0B" stopOpacity="0.24" />
                  <Stop offset="70%" stopColor="#EA580C" stopOpacity="0.09" />
                  <Stop offset="100%" stopColor="#090807" stopOpacity="0" />
                </RadialGradient>
              </Defs>
              <Circle cx="160" cy="160" r="158" fill="url(#honeyAura)" />
            </Svg>
          </Animated.View>

          {/* Triple Sonar Ripple Waves */}
          <SonarRing
            size={isCompactHeight ? 124 : 138}
            delayMs={0}
            durationMs={2600}
            maxScale={1.82}
            borderColor="rgba(250, 204, 21, 0.38)"
          />
          <SonarRing
            size={isCompactHeight ? 124 : 138}
            delayMs={860}
            durationMs={2600}
            maxScale={1.68}
            borderColor="rgba(251, 146, 60, 0.34)"
          />
          <SonarRing
            size={isCompactHeight ? 124 : 138}
            delayMs={1720}
            durationMs={2600}
            maxScale={1.52}
            borderColor="rgba(254, 240, 138, 0.32)"
          />

          {/* Interactive Tap Ripple Burst */}
          <Animated.View
            pointerEvents="none"
            style={[styles.tapRippleRing, tapRippleStyle]}
          />

          {/* Counter-Rotating Dual Constellation Orbits */}
          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbitHaloOuter,
              isCompactHeight && { width: scale(172), height: scale(172) },
              orbitOuterStyle,
            ]}
          >
            <View style={styles.orbitSparkPrimary} />
            <View style={styles.orbitSparkFaint} />
          </Animated.View>

          <Animated.View
            pointerEvents="none"
            style={[
              styles.orbitHaloInner,
              isCompactHeight && { width: scale(140), height: scale(140) },
              orbitInnerStyle,
            ]}
          >
            <View style={styles.orbitSparkSecondary} />
          </Animated.View>

          {/* Centerpiece Glass-Framed Emblem + Reactive Live Pill */}
          <Animated.View entering={FadeIn.duration(420)} style={{ alignItems: "center" }}>
            <TouchableOpacity activeOpacity={0.92} onPress={handleEmblemTap}>
              <Animated.View style={emblemAnimatedStyle}>
                <LinearGradient
                  colors={[
                    "#FDE047",
                    "rgba(250, 204, 21, 0.6)",
                    "rgba(234, 88, 12, 0.45)",
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[
                    styles.logoFrameGradient,
                    isCompactHeight && {
                      width: scale(104),
                      height: scale(104),
                      borderRadius: scale(30),
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.logoCardInner,
                      isCompactHeight && { borderRadius: scale(28) },
                    ]}
                  >
                    <LinearGradient
                      colors={[
                        "rgba(255,255,255,0.16)",
                        "rgba(250,204,21,0.04)",
                        "transparent",
                      ]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={styles.logoCardGloss}
                    />
                    <Animated.View style={[styles.logoSheenBeam, sheenAnimatedStyle]} />
                    <Image
                      source={require("../assets/images/splash-icon.png")}
                      style={[
                        styles.logo,
                        isCompactHeight && { width: scale(72), height: scale(72) },
                      ]}
                      resizeMode="contain"
                    />
                  </View>
                </LinearGradient>

                {/* Floating Reactive Live Badge */}
                <View style={styles.microTypingPill}>
                  {microMode === "dots" ? (
                    <>
                      <TypingWaveDot delayMs={0} />
                      <TypingWaveDot delayMs={160} />
                      <TypingWaveDot delayMs={320} />
                    </>
                  ) : microMode === "chat" ? (
                    <Icons.ChatCircleDots size={scale(14)} color="#FACC15" weight="fill" />
                  ) : microMode === "call" ? (
                    <Icons.PhoneCall size={scale(14)} color="#38BDF8" weight="fill" />
                  ) : microMode === "bolt" ? (
                    <Icons.Lightning size={scale(14)} color="#FDE047" weight="fill" />
                  ) : microMode === "flame" ? (
                    <Icons.Flame size={scale(14)} color="#FB923C" weight="fill" />
                  ) : (
                    <Icons.Drop size={scale(14)} color="#FACC15" weight="fill" />
                  )}
                </View>
              </Animated.View>
            </TouchableOpacity>
          </Animated.View>
        </View>

        {/* Bold Brand Wordmark & Tagline */}
        <Animated.View
          entering={FadeInUp.delay(80).duration(380)}
          style={styles.brandBlock}
        >
          <View style={styles.wordmarkRow}>
            <Text style={styles.brandTitle} maxFontSizeMultiplier={1.25} numberOfLines={1}>
              BYDROP
            </Text>
            <Animated.View
              style={[
                styles.amberLiveDot,
                dotAnimatedStyle,
                isReady && { backgroundColor: "#22c55e", shadowColor: "#22c55e" },
              ]}
            />
          </View>
          <Text style={styles.brandTagline} maxFontSizeMultiplier={1.2} numberOfLines={1}>
            Instant messages. Crystal-clear calls.
          </Text>
        </Animated.View>

        {/* Interactive "While You Wait" Bydrop Insider Discovery Card */}
        <Animated.View
          entering={FadeInUp.delay(140).duration(400)}
          style={styles.tipWrapper}
        >
          <Animated.View style={tipCardAnimStyle}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={handleNextTip}
              onLayout={(e) => {
                const w = e.nativeEvent.layout.width;
                if (w > 0) setTipCardWidth(w);
              }}
              style={styles.tipCard}
            >
            <LinearGradient
              colors={[
                "rgba(255, 255, 255, 0.08)",
                "rgba(250, 204, 21, 0.03)",
                "rgba(20, 16, 11, 0.72)",
              ]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={StyleSheet.absoluteFill}
            />

            <View style={styles.tipHeaderRow}>
              <View
                style={[
                  styles.tipBadge,
                  { borderColor: `${currentTip.accent}55` },
                ]}
              >
                <TipIcon size={scale(12)} color={currentTip.accent} weight="fill" />
                <Text style={[styles.tipBadgeText, { color: currentTip.accent }]}>
                  {currentTip.badge}
                </Text>
              </View>

              <View style={styles.tipNavHint}>
                <Text style={styles.tipNavHintText}>Tap for next</Text>
                <Icons.ArrowRight
                  size={scale(11)}
                  color="rgba(255, 255, 255, 0.55)"
                  weight="bold"
                />
              </View>
            </View>

            <Text style={styles.tipTitle} numberOfLines={1}>
              {currentTip.title}
            </Text>
            <Text style={styles.tipDetail} numberOfLines={2}>
              {currentTip.detail}
            </Text>

            <View style={styles.tipDotsRow}>
              {INSIDER_TIPS.map((t, idx) => (
                <View
                  key={t.id}
                  style={[
                    styles.tipDot,
                    idx === tipIndex && {
                      width: scale(16),
                      backgroundColor: currentTip.accent,
                    },
                  ]}
                />
              ))}
            </View>

              <View style={styles.tipHairlineTrack}>
                <Animated.View
                  style={[
                    styles.tipHairlineFill,
                    { backgroundColor: currentTip.accent },
                    tipHairlineStyle,
                  ]}
                />
              </View>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>

        {/* Subtle interactive prompt when cold-start takes > 2s */}
        {score === 0 && elapsedSecs >= 2 && !isReady && (
          <Text style={styles.playHintText}>
            Tap glowing drops or the logo to play while waking ✨
          </Text>
        )}
      </View>

      {/* Bottom Live Status Capsule, Percentage & Shimmering Progress Track */}
      <Animated.View
        entering={FadeInUp.delay(180).duration(360)}
        style={[
          styles.footerContainer,
          {
            paddingBottom: Math.max(
              insets.bottom + verticalScale(16),
              verticalScale(26)
            ),
          },
        ]}
      >
        <View style={styles.statusRow}>
          <View style={[styles.statusCapsule, isReady && styles.statusCapsuleReady]}>
            <View
              style={[
                styles.statusIndicatorDot,
                isReady && { backgroundColor: "#22c55e" },
              ]}
            />
            <Text style={styles.statusText} maxFontSizeMultiplier={1.15} numberOfLines={1}>
              {statusText}
            </Text>
          </View>

          <View style={[styles.pctPill, isReady && styles.pctPillReady]}>
            <Text
              style={[
                styles.pctText,
                isReady && { color: "#4ADE80" },
              ]}
            >
              {progressPct}%
            </Text>
          </View>
        </View>

        <View style={[styles.progressTrack, { width: trackWidth }]}>
          <Animated.View style={[styles.progressFillBar, fillBarStyle]}>
            <LinearGradient
              colors={
                isReady
                  ? ["#16A34A", "#22C55E", "#86EFAC"]
                  : ["#EA580C", colors.primary, "#FDE047"]
              }
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={StyleSheet.absoluteFill}
            />
            <View style={styles.progressCometTip} />
          </Animated.View>
          <Animated.View
            style={[
              styles.progressSweepWrapper,
              { width: indicatorWidth },
              shimmerBarStyle,
            ]}
          >
            <LinearGradient
              colors={[
                "rgba(255, 255, 255, 0)",
                "rgba(255, 255, 255, 0.72)",
                "rgba(255, 255, 255, 0)",
              ]}
              start={{ x: 0, y: 0.5 }}
              end={{ x: 1, y: 0.5 }}
              style={styles.progressSweepGradient}
            />
          </Animated.View>
        </View>

        {!isReady && elapsedSecs >= 10 && (
          <Animated.View entering={FadeIn.duration(350)}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => {
                hapticTap("light");
                forceBypassWarmup();
              }}
              style={styles.bypassBtn}
            >
              <Text style={styles.bypassText}>Continue anyway</Text>
              <Icons.CaretRight size={scale(12)} color="rgba(255,255,255,0.65)" weight="bold" />
            </TouchableOpacity>
          </Animated.View>
        )}
      </Animated.View>

      {/* Radial Burst Particles Layer */}
      {bursts.map((burst) => (
        <TapBurstEffect key={burst.id} item={burst} />
      ))}
    </View>
  );
};

export default SplashScreen;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#070605",
    justifyContent: "space-between",
    alignItems: "center",
    overflow: "hidden",
  },
  patternOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    opacity: 0.06,
  },
  topHudRow: {
    width: "100%",
    paddingHorizontal: scale(18),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    zIndex: 30,
  },
  hudPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(7),
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.2)",
    paddingHorizontal: scale(11),
    paddingVertical: verticalScale(6),
    borderRadius: radius.full,
  },
  hudPillReady: {
    borderColor: "rgba(34, 197, 94, 0.45)",
    backgroundColor: "rgba(34, 197, 94, 0.12)",
  },
  hudEngineText: {
    fontSize: scale(10),
    fontWeight: "800",
    color: "rgba(255, 255, 255, 0.86)",
    letterSpacing: 1.1,
  },
  scoreHudPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(6),
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    paddingHorizontal: scale(11),
    paddingVertical: verticalScale(5.5),
    borderRadius: radius.full,
  },
  scoreHudPillActive: {
    borderColor: "rgba(250, 204, 21, 0.55)",
    backgroundColor: "rgba(250, 204, 21, 0.14)",
  },
  scoreHudText: {
    fontSize: scale(12),
    fontWeight: "900",
    color: "#FFFFFF",
  },
  comboBadge: {
    backgroundColor: "rgba(251, 146, 60, 0.25)",
    borderRadius: radius.full,
    paddingHorizontal: scale(6),
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: "rgba(251, 146, 60, 0.65)",
  },
  comboText: {
    fontSize: scale(10),
    fontWeight: "900",
    color: "#FED7AA",
  },
  bestHudText: {
    fontSize: scale(9.5),
    fontWeight: "800",
    color: "rgba(254, 240, 138, 0.72)",
    letterSpacing: 0.4,
    marginLeft: scale(2),
  },
  centerStage: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: scale(18),
    width: "100%",
  },
  emblemStage: {
    alignItems: "center",
    justifyContent: "center",
    width: scale(216),
    height: scale(216),
  },
  reactionPill: {
    position: "absolute",
    top: -verticalScale(6),
    zIndex: 35,
    backgroundColor: "rgba(28, 22, 14, 0.92)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.6)",
    paddingHorizontal: scale(11),
    paddingVertical: verticalScale(4),
    borderRadius: radius.full,
  },
  reactionText: {
    fontSize: scale(11),
    fontWeight: "800",
    color: "#FDE047",
    letterSpacing: 0.3,
  },
  svgAuraWrapper: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
  },
  tapRippleRing: {
    position: "absolute",
    width: scale(130),
    height: scale(130),
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: "#FDE047",
  },
  orbitHaloOuter: {
    position: "absolute",
    width: scale(190),
    height: scale(190),
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.16)",
    alignItems: "center",
  },
  orbitHaloInner: {
    position: "absolute",
    width: scale(152),
    height: scale(152),
    borderRadius: radius.full,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(251, 146, 60, 0.24)",
    alignItems: "center",
  },
  orbitSparkPrimary: {
    width: scale(9),
    height: scale(9),
    borderRadius: radius.full,
    backgroundColor: "#FDE047",
    marginTop: -scale(4.5),
    shadowColor: "#FACC15",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.95,
    shadowRadius: 8,
    elevation: 6,
  },
  orbitSparkFaint: {
    position: "absolute",
    bottom: -scale(3),
    width: scale(5),
    height: scale(5),
    borderRadius: radius.full,
    backgroundColor: "rgba(250, 204, 21, 0.55)",
  },
  orbitSparkSecondary: {
    width: scale(7),
    height: scale(7),
    borderRadius: radius.full,
    backgroundColor: "#FB923C",
    marginTop: -scale(3.5),
    shadowColor: "#F97316",
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 6,
  },
  logoFrameGradient: {
    width: scale(116),
    height: scale(116),
    borderRadius: scale(33),
    padding: 2,
    shadowColor: "#FACC15",
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
    elevation: 16,
  },
  logoCardInner: {
    flex: 1,
    borderRadius: scale(31),
    backgroundColor: "#14100B",
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.09)",
  },
  logoCardGloss: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  logoSheenBeam: {
    position: "absolute",
    width: scale(36),
    height: scale(185),
    backgroundColor: "rgba(255, 249, 214, 0.42)",
  },
  logo: {
    width: scale(80),
    height: scale(80),
  },
  microTypingPill: {
    position: "absolute",
    bottom: -scale(9),
    right: -scale(6),
    minWidth: scale(36),
    height: scale(24),
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: scale(4),
    backgroundColor: "#1C1712",
    borderWidth: 1.5,
    borderColor: "rgba(250, 204, 21, 0.65)",
    paddingHorizontal: scale(9),
    borderRadius: radius.full,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 8,
    elevation: 8,
  },
  microTypingDot: {
    width: scale(5),
    height: scale(5),
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  brandBlock: {
    marginTop: verticalScale(4),
    alignItems: "center",
    gap: verticalScale(5),
  },
  wordmarkRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(9),
  },
  brandTitle: {
    fontSize: scale(32),
    fontWeight: "900",
    color: "#FFFFFF",
    letterSpacing: 7,
    textShadowColor: "rgba(250, 204, 21, 0.28)",
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 12,
  },
  amberLiveDot: {
    width: scale(9),
    height: scale(9),
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 8,
  },
  brandTagline: {
    fontSize: scale(12.5),
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.72)",
    letterSpacing: 0.35,
  },
  tipWrapper: {
    width: "100%",
    maxWidth: scale(328),
    marginTop: verticalScale(16),
  },
  tipCard: {
    borderRadius: scale(20),
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.22)",
    backgroundColor: "rgba(20, 16, 11, 0.72)",
    paddingHorizontal: scale(15),
    paddingTop: verticalScale(12),
    paddingBottom: verticalScale(12),
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  tipHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: verticalScale(6),
  },
  tipBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(5),
    backgroundColor: "rgba(255, 255, 255, 0.06)",
    borderWidth: 1,
    paddingHorizontal: scale(8),
    paddingVertical: verticalScale(3),
    borderRadius: radius.full,
  },
  tipBadgeText: {
    fontSize: scale(9.5),
    fontWeight: "800",
    letterSpacing: 0.8,
  },
  tipNavHint: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(4),
  },
  tipNavHintText: {
    fontSize: scale(10),
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.5)",
  },
  tipTitle: {
    fontSize: scale(14.5),
    fontWeight: "800",
    color: "#FFFFFF",
    letterSpacing: 0.2,
    marginBottom: verticalScale(3),
  },
  tipDetail: {
    fontSize: scale(12),
    fontWeight: "500",
    color: "rgba(255, 255, 255, 0.72)",
    lineHeight: scale(17),
  },
  tipDotsRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(5),
    marginTop: verticalScale(10),
  },
  tipDot: {
    width: scale(5),
    height: scale(5),
    borderRadius: radius.full,
    backgroundColor: "rgba(255, 255, 255, 0.22)",
  },
  tipHairlineTrack: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    height: 2.5,
    backgroundColor: "rgba(255, 255, 255, 0.06)",
  },
  tipHairlineFill: {
    height: "100%",
    opacity: 0.85,
  },
  playHintText: {
    marginTop: verticalScale(10),
    fontSize: scale(11),
    fontWeight: "600",
    color: "rgba(253, 224, 71, 0.78)",
    letterSpacing: 0.2,
  },
  footerContainer: {
    width: "100%",
    alignItems: "center",
    gap: verticalScale(9),
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(8),
  },
  statusCapsule: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(7),
    backgroundColor: "rgba(255, 255, 255, 0.055)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.1)",
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(5),
    borderRadius: radius.full,
  },
  statusCapsuleReady: {
    borderColor: "rgba(34, 197, 94, 0.42)",
    backgroundColor: "rgba(34, 197, 94, 0.12)",
  },
  statusIndicatorDot: {
    width: scale(6),
    height: scale(6),
    borderRadius: radius.full,
    backgroundColor: colors.primary,
  },
  statusText: {
    fontSize: scale(11.5),
    fontWeight: "700",
    color: "rgba(255, 255, 255, 0.86)",
    letterSpacing: 0.2,
  },
  pctPill: {
    backgroundColor: "rgba(250, 204, 21, 0.12)",
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
    paddingHorizontal: scale(9),
    paddingVertical: verticalScale(5),
    borderRadius: radius.full,
  },
  pctPillReady: {
    backgroundColor: "rgba(34, 197, 94, 0.14)",
    borderColor: "rgba(34, 197, 94, 0.42)",
  },
  pctText: {
    fontSize: scale(11),
    fontWeight: "800",
    color: "#FDE047",
  },
  progressTrack: {
    height: 4.5,
    borderRadius: radius.full,
    backgroundColor: "rgba(255, 255, 255, 0.11)",
    overflow: "hidden",
    justifyContent: "center",
  },
  progressFillBar: {
    position: "absolute",
    left: 0,
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
    overflow: "hidden",
  },
  progressCometTip: {
    position: "absolute",
    right: 0,
    top: 0,
    bottom: 0,
    width: scale(6),
    backgroundColor: "#FFFFFF",
    opacity: 0.8,
    borderRadius: radius.full,
  },
  progressSweepWrapper: {
    height: "100%",
    opacity: 0.9,
  },
  progressSweepGradient: {
    flex: 1,
    borderRadius: radius.full,
  },
  bypassBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: scale(3),
    paddingHorizontal: scale(12),
    paddingVertical: verticalScale(4),
    borderRadius: radius.full,
    backgroundColor: "rgba(255, 255, 255, 0.05)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
    marginTop: verticalScale(2),
  },
  bypassText: {
    fontSize: scale(11),
    fontWeight: "600",
    color: "rgba(255, 255, 255, 0.72)",
  },
});
