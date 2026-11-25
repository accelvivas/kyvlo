import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useRef, useState, type ComponentRef } from 'react';
import { AppState, ScrollView, StyleSheet, Text, View } from 'react-native';

import { PersonaCardItem } from '@/components/cards/PersonaCardItem';
import { QRCardDisplay } from '@/components/cards/QRCardDisplay';
import { GlassAction } from '@/components/common/GlassAction';
import { Screen } from '@/components/common/Screen';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { createCardsRepository } from '@/db/cardsRepo';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { useRouteData } from '@/hooks/useRouteData';
import type { CardMode, MyCard, UpdateCardInput } from '@/types/models';
import { getCardLinks, getCardQr, orderPersonaCards, PERSONA_DETAILS } from '@/utils/cardIdentity';

function editCard(card: MyCard) {
  router.push({ pathname: '/card/[id]', params: { id: card.id } });
}

export default function MyCardsScreen() {
  const db = useSQLiteContext();
  const load = useCallback(async () => orderPersonaCards(await createCardsRepository(db).getAll()), [db]);
  const { result, retry, updateReady } = useRouteData(load);
  const [pending, setPending] = useState(false);
  const saving = useRef(false);

  async function saveMode(card: MyCard, input: UpdateCardInput) {
    if (saving.current) return false;
    saving.current = true;
    setPending(true);
    try {
      const updated = await createCardsRepository(db).update(card.id, input);
      updateReady((cards) => cards.map((item) => item.id === updated.id ? updated : item));
      return true;
    } catch {
      return false;
    } finally {
      saving.current = false;
      setPending(false);
    }
  }

  return (
    <Screen variant="brandedTab" title="My Cards" description="Choose the identity you want to share."
      headerAction={<GlassAction label="Contacts" onPress={() => router.push('/contacts')} />}>
      {result.status === 'loading' && <ScreenState kind="loading" title="Loading cards" />}
      {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load cards" detail="Try reading local storage again."
        action={{ label: 'Try again', onPress: retry }} />}
      {result.status === 'ready' && (result.value.length ? (
        <IdentityCarousel cards={result.value} pending={pending} saveMode={saveMode} />
      ) : <ScreenState kind="empty" title="No cards available" detail="Your local identities will appear here when available." />)}
    </Screen>
  );
}

type SaveMode = (card: MyCard, input: UpdateCardInput) => Promise<boolean>;

function IdentityCarousel({ cards, pending, saveMode }: { cards: MyCard[]; pending: boolean; saveMode: SaveMode }) {
  const [width, setWidth] = useState(0);
  const [index, setIndex] = useState(0);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const active = Math.min(index, cards.length - 1);
  const activeCard = cards[active];
  const peek = theme.spacing.md;
  const step = width - 2 * peek;
  const goTo = (next: number) => {
    if (next === active) return;
    pager.current?.scrollTo({ x: step * next, animated: false });
    setIndex(next);
  };

  return (
    <View style={styles.carousel} onLayout={({ nativeEvent }) => setWidth(Math.floor(nativeEvent.layout.width))}>
      {step > 0 && (
        <ScrollView key={width} ref={pager} horizontal snapToInterval={step} decelerationRate="fast"
          disableIntervalMomentum showsHorizontalScrollIndicator={false} contentOffset={{ x: active * step, y: 0 }}
          contentContainerStyle={{ paddingHorizontal: peek }}
          onMomentumScrollEnd={({ nativeEvent }) => {
            setIndex(Math.max(0, Math.min(cards.length - 1, Math.round(nativeEvent.contentOffset.x / step))));
          }}>
          {cards.map((card, position) => (
            <View key={card.id} style={{ width: step, paddingHorizontal: theme.spacing.xs }}
              pointerEvents={position === active ? 'auto' : 'none'}
              accessibilityElementsHidden={position !== active}
              importantForAccessibility={position === active ? 'auto' : 'no-hide-descendants'}>
              <PersonaCardItem card={card} onEdit={() => editCard(card)} />
            </View>
          ))}
        </ScrollView>
      )}
      <View style={styles.pager}>
        <GlassAction label="Previous" disabled={active === 0} onPress={() => goTo(active - 1)} />
        <Text accessibilityLiveRegion="polite" style={styles.position}>
          {PERSONA_DETAILS[activeCard.persona].label} · {active + 1} of {cards.length}
        </Text>
        <GlassAction label="Next" disabled={active === cards.length - 1} onPress={() => goTo(active + 1)} />
      </View>
      <CardSharing key={activeCard.id} card={activeCard} pending={pending} saveMode={saveMode} />
    </View>
  );
}

function CardSharing({ card, pending, saveMode }: { card: MyCard; pending: boolean; saveMode: SaveMode }) {
  const [selecting, setSelecting] = useState(false);
  const [showing, setShowing] = useState(false);
  const [error, setError] = useState(false);
  const foreground = useForegroundRoute();
  const links = getCardLinks(card);
  const primary = links.find((link) => link.key === card.primaryLinkPlatform);
  const mode: CardMode = selecting ? 'primary_link' : card.defaultMode;
  const qr = getCardQr(card);
  const close = () => setShowing(false);

  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') setShowing(false);
    });
    return () => { subscription.remove(); setShowing(false); };
  }, []));

  async function persist(input: UpdateCardInput) {
    close();
    setError(false);
    if (await saveMode(card, input)) setSelecting(false);
    else setError(true);
  }

  function chooseMode(next: CardMode) {
    close();
    setError(false);
    if (next === 'primary_link' && !primary) {
      setSelecting(true);
    } else {
      setSelecting(false);
      if (card.defaultMode !== next) void persist({ defaultMode: next });
    }
  }

  return (
    <View style={styles.sharing}>
      <View style={styles.options}>
        <GlassAction label="vCard" selected={mode === 'vcard'} primary={mode === 'vcard'} disabled={pending}
          onPress={() => chooseMode('vcard')} />
        <GlassAction label="Direct Link" selected={mode === 'primary_link'} primary={mode === 'primary_link'} disabled={pending}
          onPress={() => chooseMode('primary_link')} />
      </View>
      {mode === 'primary_link' && (
        <View style={styles.options}>
          {primary && !selecting && <Text style={styles.hint}>Primary link · {primary.label}</Text>}
          {links.length > 0 && !selecting &&
            <GlassAction label="Choose link" disabled={pending} onPress={() => { close(); setSelecting(true); }} />}
        </View>
      )}
      {mode === 'primary_link' && (selecting || !primary) && (
        <View style={styles.linkPicker}>
          <Text accessibilityRole="header" style={styles.heading}>Choose a primary link</Text>
          {links.length ? (
            <View style={styles.options}>
              {links.map((link) => (
                <GlassAction key={link.key} label={link.label} selected={link.key === primary?.key} disabled={pending}
                  onPress={() => { void persist({ defaultMode: 'primary_link', primaryLinkPlatform: link.key }); }} />
              ))}
              {primary && <GlassAction label="Cancel selection" disabled={pending} onPress={() => setSelecting(false)} />}
            </View>
          ) : (
            <>
              <Text style={styles.hint}>Add a supported profile or portfolio URL in the editor.</Text>
              <GlassAction label="Set up links" disabled={pending} onPress={() => editCard(card)} />
            </>
          )}
        </View>
      )}
      {!selecting && (mode === 'vcard' || primary) && (
        qr.status === 'VALID' ? <GlassAction label="Show QR" primary disabled={pending} onPress={() => setShowing(true)} /> :
          <Text accessibilityLiveRegion="polite" style={styles.hint}>{qr.message}</Text>
      )}
      {error && <Text accessibilityLiveRegion="polite" style={styles.error}>Couldn’t save the selection. Try again.</Text>}
      {foreground && showing && !selecting && qr.status === 'VALID' && (
        <QRCardDisplay value={qr.value} mode={card.defaultMode} name={card.fullName} onClose={close} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  carousel: { marginTop: theme.spacing.lg, gap: theme.spacing.compact },
  pager: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: theme.spacing.xs },
  position: { ...theme.typography.caption, color: theme.colors.textMuted },
  sharing: { gap: theme.spacing.compact, paddingTop: theme.spacing.sm },
  options: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm },
  linkPicker: { gap: theme.spacing.sm, alignItems: 'flex-start' },
  heading: { ...theme.typography.heading, color: theme.colors.text },
  hint: { ...theme.typography.secondary, color: theme.colors.textMuted, flexShrink: 1 },
  error: { ...theme.typography.secondary, color: theme.colors.error },
});
