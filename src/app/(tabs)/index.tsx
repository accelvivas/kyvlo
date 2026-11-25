import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { GlassSurface } from '@/components/common/GlassSurface';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createCardsRepository } from '@/db/cardsRepo';
import { useRouteData } from '@/hooks/useRouteData';
import type { Persona } from '@/types/models';

type Identity = { id: string; persona: Persona; title: string };
const names = { professional: 'Professional', social: 'Social', gaming: 'Gaming' } satisfies Record<Persona, string>;

export default function MyCardsScreen() {
  const db = useSQLiteContext();
  const load = useCallback(async () => (await createCardsRepository(db).getAll())
    .map(({ id, persona, title, fullName }) => ({ id, persona, title: fullName || title })), [db]);
  const { result, retry } = useRouteData(load);

  return (
    <Screen variant="brandedTab" title="My Cards" description="Choose the identity you want to share."
      headerAction={<GlassAction label="Contacts" onPress={() => router.push('/contacts')} />}>
      {result.status === 'loading' && <ScreenState kind="loading" title="Loading cards" />}
      {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load cards" detail="Try again from local storage."
        action={{ label: 'Try again', onPress: retry }} />}
      {result.status === 'ready' && (result.value.length ? <IdentityCarousel cards={result.value} /> :
        <ScreenState kind="empty" title="No cards available" detail="Your local personas will appear here when available." />)}
    </Screen>
  );
}

function IdentityCarousel({ cards }: { cards: Identity[] }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const active = Math.min(index, cards.length - 1);
  const showPage = (next: number) => {
    pager.current?.scrollTo({ x: width * next, animated: false });
    setIndex(next);
  };

  return (
    <View style={styles.carousel} onLayout={({ nativeEvent }) => {
      const next = Math.floor(nativeEvent.layout.width);
      if (next !== width) {
        setWidth(next);
        setIndex(0);
      }
    }}>
      {width > 0 && (
        <>
          <ScrollView key={width} ref={pager} horizontal pagingEnabled snapToInterval={width}
            showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
            onMomentumScrollEnd={({ nativeEvent }) => {
              setIndex(Math.max(0, Math.min(cards.length - 1, Math.round(nativeEvent.contentOffset.x / width))));
            }}>
            {cards.map((card, position) => (
              <View key={card.id} style={{ width }}
                accessibilityElementsHidden={position !== active}
                importantForAccessibility={position === active ? 'auto' : 'no-hide-descendants'}>
                <GlassSurface variant="quiet" style={styles.card}>
                  <Text style={[styles.persona, { color: theme.colors.persona[card.persona] }]}>{names[card.persona]}</Text>
                  <Text accessibilityRole="header" style={styles.name}>{card.title || 'Set up this identity'}</Text>
                  <GlassAction label={card.title ? 'Edit card' : 'Set up card'} primary
                    onPress={() => router.push({ pathname: '/card/[id]', params: { id: card.id } })} />
                </GlassSurface>
              </View>
            ))}
          </ScrollView>
          {cards.length > 1 && (
            <View style={styles.pager}>
              <GlassAction label="Previous" disabled={active === 0} onPress={() => showPage(active - 1)} />
              <Text accessibilityLiveRegion="polite" style={styles.position}>{active + 1} of {cards.length}</Text>
              <GlassAction label="Next" disabled={active === cards.length - 1} onPress={() => showPage(active + 1)} />
            </View>
          )}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  carousel: { marginTop: theme.spacing.lg, gap: theme.spacing.sm },
  card: { padding: theme.spacing.lg, gap: theme.spacing.md },
  persona: { ...theme.typography.secondary, fontWeight: '600' },
  name: { ...theme.typography.title, color: theme.colors.text },
  pager: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.xs },
  position: { ...theme.typography.caption, color: theme.colors.textMuted },
});
