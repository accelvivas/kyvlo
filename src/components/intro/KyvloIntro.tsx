import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { AppState, Image, StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, Easing, Extrapolation, interpolate, ReduceMotion,
  useAnimatedStyle, useReducedMotion, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { theme } from '@/constants/theme';

const logo = require('../../../assets/images/KYVLO LOGO.png');
const black = '#000000';
const duration = 2450;
const reducedDuration = 210;

// Cell centers sampled offline from the source PNG's alpha channel. The cell grid
// sits inside the original 1254-square image and keeps its transparent margins.
const silhouette = [
  '.##.....##', '####...###', '###...###.', '##...###..', '##..###...',
  '##.###....', '#####..#..', '####..###.', '###....###', '.#......##',
];
const pixels = silhouette.flatMap((row, y) => [...row].flatMap((cell, x) => cell === '#' ? [{
  x: (355 + (x + 0.5) * 54.4) / 1254, y: (367 + (y + 0.5) * 52.3) / 1254,
  dx: (x - 4.5) * 0.068, dy: (y - 4.5) * 0.062,
  delay: ((x * 3 + y * 7) % 11) * 28,
  accent: (x + y * 10) % 19 === 0,
}] : []));

let started = false;
let splashRelease: Promise<void> | undefined;
void SplashScreen.preventAutoHideAsync().catch(() => {});

export function hasStartedIntro() { return started; }

function releaseSplash() {
  splashRelease ??= SplashScreen.hideAsync().catch(() => {
    try { SplashScreen.hide(); } catch { /* Still let React finish the presentation. */ }
  });
  return splashRelease;
}

export function KyvloIntro({ onFinish, skip }: { onFinish: () => void; skip: boolean }) {
  const [laidOut, setLaidOut] = useState(false);
  const [size, setSize] = useState(230);
  const [logoReady, setLogoReady] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);
  const prefersReducedMotion = useReducedMotion();
  // The server cannot know the browser's motion preference. Keep the first
  // render identical and pick the motion path after the surface lays out.
  const reduced = laidOut && prefersReducedMotion;
  const time = useSharedValue(0);
  const live = useRef(false);
  const finished = useRef(false);

  useEffect(() => {
    if (!laidOut) return;
    live.current = true;
    started = true;
    let active = true;
    const finish = () => {
      if (!active || !live.current || finished.current) return;
      finished.current = true;
      onFinish();
    };
    // Layout gives the black surface a frame before dismissing the native splash.
    const frame = requestAnimationFrame(() => {
      void releaseSplash();
      if (skip || logoFailed || AppState.currentState === 'background') finish();
    });
    const state = AppState.addEventListener('change', (next) => {
      if (next === 'background') { void releaseSplash(); finish(); }
    });
    // Covers a missing image callback or interrupted native animation.
    const watchdog = setTimeout(() => { void releaseSplash(); finish(); }, 3250);
    return () => {
      active = false;
      live.current = false;
      cancelAnimationFrame(frame);
      clearTimeout(watchdog);
      state.remove();
    };
  }, [laidOut, logoFailed, onFinish, skip]);

  useEffect(() => {
    if (!laidOut || !logoReady || skip || logoFailed || finished.current) return;
    let active = true;
    function complete() {
      if (!active || !live.current || finished.current) return;
      finished.current = true;
      onFinish();
    }
    const frame = requestAnimationFrame(() => {
      void releaseSplash();
      time.set(withTiming(reduced ? reducedDuration : duration, {
        duration: reduced ? reducedDuration : duration, easing: Easing.linear, reduceMotion: ReduceMotion.Never,
      }, (done) => { if (done) scheduleOnRN(complete); }));
    });
    return () => { active = false; cancelAnimationFrame(frame); cancelAnimation(time); };
  }, [laidOut, logoReady, logoFailed, skip, reduced, onFinish, time]);

  const overlay = useAnimatedStyle(() => ({ opacity: reduced
    ? interpolate(time.get(), [105, 210], [1, 0], Extrapolation.CLAMP)
    : interpolate(time.get(), [2150, duration], [1, 0], Extrapolation.CLAMP) }));
  const mark = useAnimatedStyle(() => ({ opacity: interpolate(time.get(), reduced ? [0, 85] : [1280, 1550], [0, 1], Extrapolation.CLAMP) }));
  const word = useAnimatedStyle(() => ({
    opacity: interpolate(time.get(), reduced ? [0, 85] : [1550, 1950], [0, 1], Extrapolation.CLAMP),
    transform: [{ translateY: reduced ? 0 : interpolate(time.get(), [1550, 1950], [8, 0], Extrapolation.CLAMP) }],
  }));

  return (
    <Animated.View testID="kyvlo-intro" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      onLayout={({ nativeEvent: { layout: { width, height } } }) => {
        if (width > 0 && height > 0) setSize(Math.min(270, width * 0.72, height * 0.57));
        setLaidOut(true);
      }} style={[StyleSheet.absoluteFill, styles.overlay, overlay]}>
      <View style={{ width: size, height: size * 0.62 }}>
        <View style={[styles.stage, { width: size, height: size, top: -size * 0.19 }]}>
          {laidOut && !reduced && pixels.map((pixel, index) => <Pixel key={index} pixel={pixel} size={size} time={time} />)}
          <Animated.View style={[StyleSheet.absoluteFill, mark]}>
            <Image source={logo} resizeMode="contain" fadeDuration={0} onLoad={() => setLogoReady(true)}
              onError={() => setLogoFailed(true)} style={[styles.logo, { width: size, height: size }]} />
          </Animated.View>
        </View>
      </View>
      <Animated.Text style={[styles.word, word]}>KYVLO</Animated.Text>
    </Animated.View>
  );
}

function Pixel({ pixel, size, time }: { pixel: typeof pixels[number]; size: number; time: SharedValue<number> }) {
  const moduleSize = size * 0.038;
  const motion = useAnimatedStyle(() => {
    const t = time.get();
    const progress = interpolate(t, [565 + pixel.delay, 1260 + pixel.delay * 0.18], [0, 1], Extrapolation.CLAMP);
    const travel = 1 - progress * progress * (3 - 2 * progress);
    return {
      opacity: interpolate(t, [195 + pixel.delay, 470 + pixel.delay, 1280, 1490], [0, 1, 1, 0], Extrapolation.CLAMP),
      transform: [{ translateX: size * pixel.dx * travel }, { translateY: size * pixel.dy * travel }, { scale: 1 - travel * 0.34 }],
    };
  });
  return <Animated.View style={[styles.pixel, { left: pixel.x * size - moduleSize / 2, top: pixel.y * size - moduleSize / 2,
    width: moduleSize, height: moduleSize, backgroundColor: pixel.accent ? theme.colors.focus : theme.colors.brandMark }, motion]} />;
}

const styles = StyleSheet.create({
  overlay: { backgroundColor: black, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  stage: { position: 'absolute' },
  logo: { tintColor: theme.colors.brandMark },
  pixel: { position: 'absolute', borderRadius: 1 },
  word: { fontSize: 25, fontWeight: '900', letterSpacing: 5, paddingLeft: 5, color: theme.colors.brandMark },
});
