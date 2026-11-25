import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useReducedMotion, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import type { GlassTarget } from '@/components/common/GlassSurface';
import { theme } from '@/constants/theme';
import type { MyCard } from '@/types/models';
import { PERSONA_DETAILS } from '@/utils/cardIdentity';
import { personaSwipeDirection, wrapPersona } from '@/utils/personaDeck';
import type { LinkDestination } from '@/utils/urlSecurity';

import { CardIcon } from './CardVisuals';
import { PersonaCardItem } from './PersonaCardItem';

const spring = { damping: 23, stiffness: 215, mass: 0.72, overshootClamping: true };

export function VerticalPersonaDeck({ cards, index, onSelect, onEdit, onLink, scroll, target }: {
  cards: MyCard[]; index: number; onSelect: (index: number) => void; onEdit: () => void;
  onLink: (destination: LinkDestination) => void; scroll: ReturnType<typeof Gesture.Native>; target: GlassTarget;
}) {
  const reduced = useReducedMotion();
  const { width, height, fontScale } = useWindowDimensions();
  const [cardHeight, setCardHeight] = useState(0);
  const swipeEnabled = cards.length > 1 && fontScale <= 1.5 && cardHeight < height * 0.78;
  const travel = width < 360 ? 52 : 67;
  const progress = useSharedValue(0);
  const transitioning = useSharedValue(false);
  const active = cards[index];
  const next = wrapPersona(index + 1, cards.length);
  const previous = wrapPersona(index - 1, cards.length);
  useFocusEffect(useCallback(() => () => {
    cancelAnimation(progress);
    progress.set(0);
    transitioning.set(false);
  }, [progress, transitioning]));

  const switchCard = useCallback((position: number, direction: number) => {
    onSelect(position);
    if (reduced) {
      progress.set(0);
      transitioning.set(false);
      return;
    }
    progress.set(direction * 35);
    progress.set(withSpring(0, spring, () => { transitioning.set(false); }));
  }, [onSelect, progress, reduced, transitioning]);

  function tap(position: number, direction: number) {
    if (position === index || transitioning.get()) return;
    transitioning.set(true);
    cancelAnimation(progress);
    switchCard(position, direction);
  }

  const pan = Gesture.Pan().activeOffsetY([-15, 15]).failOffsetX([-20, 20]).maxPointers(1)
    .enabled(swipeEnabled).blocksExternalGesture(scroll)
    .onUpdate(({ translationY }) => {
      if (!reduced && !transitioning.get()) progress.set(Math.max(-travel, Math.min(travel, translationY * 0.48)));
    })
    .onEnd(({ translationY, velocityY }, success) => {
      if (!success || transitioning.get()) return;
      const direction = personaSwipeDirection(translationY, velocityY);
      if (!direction) {
        progress.set(reduced ? 0 : withSpring(0, spring));
        return;
      }
      const position = direction === 1 ? next : previous;
      transitioning.set(true);
      if (reduced) { scheduleOnRN(switchCard, position, direction); return; }
      progress.set(withTiming(-direction * travel, { duration: 120 }, (finished) => {
        if (finished) scheduleOnRN(switchCard, position, direction);
        else transitioning.set(false);
      }));
    })
    .onFinalize((_event, success) => {
      if (!success && !transitioning.get()) progress.set(reduced ? 0 : withSpring(0, spring));
    });

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: progress.get() }, { scale: 1 - Math.min(1, Math.abs(progress.get()) / travel) * 0.045 }],
    opacity: 1 - Math.min(1, Math.abs(progress.get()) / travel) * 0.16,
  }));
  const topStyle = useAnimatedStyle(() => {
    const amount = Math.max(0, progress.get() / travel);
    return { transform: [{ translateY: amount * 24 }, { scale: 1 + amount * 0.035 }], opacity: 0.88 + amount * 0.12 };
  });
  const bottomStyle = useAnimatedStyle(() => {
    const amount = Math.max(0, -progress.get() / travel);
    return { transform: [{ translateY: -amount * 24 }, { scale: 1 + amount * 0.035 }], opacity: 0.88 + amount * 0.12 };
  });

  return (
    <View style={styles.deck}>
      <GestureDetector gesture={pan}>
        <View collapsable={false} style={styles.stack}>
          {cards.length > 1 && <Animated.View style={[styles.peekTop, topStyle]}>
            <Peek card={cards[previous]} onPress={() => tap(previous, -1)} />
          </Animated.View>}
          <Animated.View style={[styles.front, frontStyle]}
            onLayout={({ nativeEvent }) => setCardHeight(nativeEvent.layout.height)}>
            <PersonaCardItem card={active} position={index + 1} count={cards.length} target={target}
              onEdit={onEdit} onLink={onLink} />
          </Animated.View>
          {cards.length > 1 && <Animated.View style={[styles.peekBottom, bottomStyle]}>
            <Peek card={cards[next]} onPress={() => tap(next, 1)} />
          </Animated.View>}
        </View>
      </GestureDetector>
      {cards.length > 1 && <>
        <View style={styles.dots}>
          {cards.map((card, position) => (
            <PersonaDot key={card.id} accent={theme.colors.persona[card.persona]} selected={position === index}
              label={PERSONA_DETAILS[card.persona].label + ', ' + (position + 1) + ' of ' + cards.length}
              onPress={() => tap(position, position === next ? 1 : -1)} />
          ))}
        </View>
        <View style={styles.help}>
          <CardIcon name="swipe" size={19} color={theme.colors.textMuted} />
          <Text style={styles.hint}>{swipeEnabled ? 'Swipe up or down to switch cards' : 'Tap a card preview or dot to switch cards'}</Text>
        </View>
      </>}
    </View>
  );
}

function PersonaDot({ accent, selected, label, onPress }: { accent: string; selected: boolean; label: string; onPress: () => void }) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(selected ? 1.55 : 1);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    const next = selected ? 1.55 : 1;
    scale.set(reduced ? next : withTiming(next, { duration: 160 }));
  }, [scale, reduced, selected]);
  const style = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} accessibilityLabel={label}
    onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} onPress={onPress}
    style={({ pressed }) => [styles.dotTarget, focused && styles.dotFocus, pressed && styles.pressed]}>
    <Animated.View style={[styles.dot, selected && { backgroundColor: accent }, style]} />
  </Pressable>;
}

function Peek({ card, onPress }: { card: MyCard; onPress: () => void }) {
  const label = PERSONA_DETAILS[card.persona].label;
  const accent = theme.colors.persona[card.persona];
  return <Pressable accessibilityRole="button" accessibilityLabel={'Select ' + label} onPress={onPress}
    style={({ pressed }) => [styles.peek, { borderColor: accent + '88' }, pressed && styles.pressed]}>
    <View style={[styles.peekIcon, { backgroundColor: accent + '28' }]}><CardIcon name={card.persona} color={accent} /></View>
    <View style={styles.peekCopy}>
      <Text style={[styles.peekLabel, { color: accent }]}>{label}</Text>
      {!!card.fullName && <Text numberOfLines={1} style={styles.peekName}>{card.fullName}</Text>}
    </View>
    <CardIcon name="right" size={18} color={theme.colors.textMuted} />
  </Pressable>;
}

const styles = StyleSheet.create({
  deck: { position: 'relative', paddingRight: 17 },
  stack: { paddingHorizontal: 2 },
  front: { zIndex: 2 },
  peekTop: { zIndex: 1, marginHorizontal: 21, marginBottom: -14 },
  peekBottom: { zIndex: 1, marginHorizontal: 21, marginTop: -14 },
  peek: { minHeight: 66, borderRadius: 24, backgroundColor: theme.cardDeck.preview, borderWidth: 1,
    paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  peekIcon: { width: 35, height: 35, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  peekCopy: { flex: 1 },
  peekLabel: { ...theme.typography.body, fontWeight: '700' },
  pressed: { opacity: 0.72 },
  dots: { position: 'absolute', right: -20, top: '50%', transform: [{ translateY: -83 }] },
  dotTarget: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: 'transparent',
    alignItems: 'center', justifyContent: 'center' },
  dotFocus: { borderColor: theme.colors.focus },
  dot: { width: 6, height: 6, borderRadius: 10, backgroundColor: theme.colors.textMuted },
  peekName: { ...theme.typography.caption, color: theme.colors.textMuted },
  help: { alignItems: 'center', gap: 2, marginTop: 8 },
  hint: { ...theme.typography.caption, color: theme.colors.textMuted, textAlign: 'center' },
});
