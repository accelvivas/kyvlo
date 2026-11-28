import { BlurTargetView } from 'expo-blur';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useContext, useMemo, useRef, useState, type ComponentRef } from 'react';
import { AppState, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CardAction, CardIcon, DeckAtmosphere } from '@/components/cards/CardVisuals';
import { QRCardDisplay } from '@/components/cards/QRCardDisplay';
import { VerticalPersonaDeck } from '@/components/cards/VerticalPersonaDeck';
import { GlassSurface, supportsAndroidGlass } from '@/components/common/GlassSurface';
import { GlassTabContext, GlassTabScene } from '@/components/common/GlassTabScene';
import { ScreenState } from '@/components/common/ScreenState';
import { SafeLinkModal } from '@/components/scan/SafeLinkModal';
import { theme } from '@/constants/theme';
import { createCardsRepository } from '@/db/cardsRepo';
import { useForegroundRoute } from '@/hooks/useForegroundRoute';
import { useRouteData } from '@/hooks/useRouteData';
import type { CardMode, CardPrimaryLink, MyCard, UpdateCardInput } from '@/types/models';
import { getCardLinks, getCardQr, orderPersonaCards } from '@/utils/cardIdentity';
import type { LinkDestination } from '@/utils/urlSecurity';

function editCard(card: MyCard) {
  router.push({ pathname: '/card/[id]', params: { id: card.id } });
}

export default function MyCardsScreen() {
  const db = useSQLiteContext();
  const load = useCallback(async () => orderPersonaCards(await createCardsRepository(db).getAll()), [db]);
  const { result, retry, updateReady } = useRouteData(load);
  const [pending, setPending] = useState(false);
  const [index, setIndex] = useState(0);
  const [destination, setDestination] = useState<LinkDestination>();
  const openDestination = useRef<LinkDestination | undefined>(undefined);
  const focused = useRef(false);
  const saving = useRef(false);
  const target = useRef<ComponentRef<typeof View>>(null);
  const scroll = useMemo(() => Gesture.Native(), []);
  const tab = useContext(GlassTabContext);
  const cards = result.status === 'ready' ? result.value : [];
  const active = Math.min(index, Math.max(0, cards.length - 1));
  const card = cards[active];
  const onEdit = useCallback(() => { if (card) editCard(card); }, [card]);

  const closeLink = useCallback(() => {
    openDestination.current = undefined;
    setDestination(undefined);
  }, []);

  useFocusEffect(useCallback(() => {
    focused.current = true;
    const app = AppState.addEventListener('change', (state) => { if (state !== 'active') closeLink(); });
    return () => { focused.current = false; app.remove(); closeLink(); };
  }, [closeLink]));

  const showLink = useCallback((link: LinkDestination) => {
    if (!focused.current || AppState.currentState !== 'active') return;
    openDestination.current = link;
    setDestination(link);
  }, []);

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

  const scene = (
    <GestureHandlerRootView style={styles.root}>
      {supportsAndroidGlass ? <BlurTargetView ref={target} pointerEvents="none" style={StyleSheet.absoluteFill}>
        <DeckAtmosphere />
      </BlurTargetView> : <DeckAtmosphere />}
      <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
        <GestureDetector gesture={scroll}>
        <ScrollView showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.scroll, { paddingBottom: (tab?.bottomInset ?? 0) + 14 }]}
          scrollIndicatorInsets={{ bottom: tab?.bottomInset ?? 0 }}>
          <View style={styles.content}>
            <View style={styles.masthead}>
              <Text accessibilityLabel="Kyvlo" style={styles.wordmark}>KYVLO</Text>
              {card && <CardAction label="Edit active card" icon="edit" compact onPress={onEdit} />}
              <CardAction label="Contacts" icon="contacts" compact onPress={() => router.push('/contacts')} />
            </View>
            <View style={styles.headingBlock}>
              <Text accessibilityRole="header" style={styles.title}>My Cards</Text>
              <View style={styles.accent} />
              <Text style={styles.subtitle}>Choose the identity you want to share.</Text>
            </View>
            {result.status === 'loading' && <ScreenState kind="loading" title="Loading cards" />}
            {result.status === 'error' && <ScreenState kind="error" title="Couldn’t load cards" detail="Try reading local storage again."
              action={{ label: 'Try again', onPress: retry }} />}
            {result.status === 'ready' && (card ? <>
              <VerticalPersonaDeck cards={cards} index={active} onSelect={setIndex} onEdit={onEdit}
                onLink={showLink} scroll={scroll} target={target} />
              <CardSharing key={card.id} card={card} pending={pending} saveMode={saveMode} />
            </> : <ScreenState kind="empty" title="No cards available" detail="Your local identities will appear here when available." />)}
          </View>
        </ScrollView>
        </GestureDetector>
      </SafeAreaView>
      {destination && <SafeLinkModal destination={destination} onClose={closeLink}
        isCurrent={() => focused.current && AppState.currentState === 'active' && openDestination.current === destination} />}
    </GestureHandlerRootView>
  );

  return tab ? <GlassTabScene registerTarget={tab.registerTarget}>{scene}</GlassTabScene> : scene;
}

type SaveMode = (card: MyCard, input: UpdateCardInput) => Promise<boolean>;

function CardSharing({ card, pending, saveMode }: { card: MyCard; pending: boolean; saveMode: SaveMode }) {
  const [selecting, setSelecting] = useState(false);
  const [candidate, setCandidate] = useState<CardPrimaryLink>();
  const [showing, setShowing] = useState(false);
  const [error, setError] = useState(false);
  const foreground = useForegroundRoute();
  const reduced = useReducedMotion();
  const links = useMemo(() => getCardLinks(card), [card]);
  const primary = links.find((link) => link.key === card.primaryLinkPlatform);
  const mode: CardMode = selecting ? 'primary_link' : card.defaultMode;
  const qr = useMemo(() => getCardQr(card), [card]);

  useFocusEffect(useCallback(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') { setShowing(false); setSelecting(false); }
    });
    return () => { subscription.remove(); setShowing(false); setSelecting(false); };
  }, []));

  async function persist(input: UpdateCardInput) {
    setShowing(false);
    setError(false);
    if (await saveMode(card, input)) setSelecting(false);
    else setError(true);
  }

  function chooseLink() {
    setShowing(false);
    setError(false);
    setCandidate(primary?.key);
    setSelecting(true);
  }

  function chooseMode(next: CardMode) {
    if (next === 'primary_link' && !primary) { chooseLink(); return; }
    if (card.defaultMode !== next) void persist({ defaultMode: next });
  }

  return (
    <View style={styles.sharing}>
      <View style={styles.segments}>
        <CardAction label="vCard" icon="vcard" appearance="segment" selected={mode === 'vcard'}
          disabled={pending} onPress={() => chooseMode('vcard')} />
        <CardAction label="Direct Link" icon="link" appearance="segment" selected={mode === 'primary_link'}
          disabled={pending} onPress={() => chooseMode('primary_link')} />
      </View>
      {mode === 'primary_link' && (
        <View style={styles.linkPanel}>
          <CardIcon name="link" color={theme.colors.textMuted} />
          <View style={styles.linkLabel}>
            <Text style={styles.muted}>Primary link</Text>
            <Text style={styles.strong}>{primary?.label ?? 'Choose a profile'}</Text>
          </View>
          <CardAction label="Choose link" disabled={pending} onPress={chooseLink}
            trailing={<CardIcon name="down" size={17} />} style={styles.choose} />
        </View>
      )}
      {qr.status === 'VALID' ? <CardAction label="Show QR" icon="qr" appearance="primary"
        disabled={pending || selecting} onPress={() => setShowing(true)} /> :
        <View style={styles.invalid}>
          <Text accessibilityLiveRegion="polite" style={styles.muted}>{qr.message}</Text>
          <CardAction label={mode === 'primary_link' && links.length ? 'Choose a primary link' : 'Edit card'}
            onPress={mode === 'primary_link' && links.length ? chooseLink : () => editCard(card)} />
        </View>}
      {error && !selecting && <Text accessibilityLiveRegion="polite" style={styles.error}>Couldn’t save the selection. Try again.</Text>}
      {foreground && showing && !selecting && qr.status === 'VALID' &&
        <QRCardDisplay value={qr.value} mode={card.defaultMode} name={card.fullName} platform={primary?.key}
          onClose={() => setShowing(false)} />}
      {foreground && selecting && (
        <Modal transparent animationType={reduced ? 'none' : 'slide'} onRequestClose={() => { if (!pending) setSelecting(false); }}>
          <SafeAreaView style={styles.backdrop} edges={['top', 'bottom', 'left', 'right']} accessibilityViewIsModal>
            <GlassSurface variant="modal" radius={28} style={styles.sheet}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.sheetContent}>
                <Text accessibilityRole="header" style={styles.title}>Choose a primary link</Text>
                {links.length ? links.map((link) =>
                  <CardAction key={link.key} label={link.label} icon="link" selected={candidate === link.key}
                    disabled={pending} onPress={() => setCandidate(link.key)} />) :
                  <Text style={styles.muted}>Add a supported profile or portfolio URL in the editor.</Text>}
                {error && <Text accessibilityLiveRegion="polite" style={styles.error}>Couldn’t save the selection. Try again.</Text>}
                {links.length ? <CardAction label="Use selected link" appearance="primary" disabled={pending || !candidate}
                  onPress={() => { if (candidate) void persist({ defaultMode: 'primary_link', primaryLinkPlatform: candidate }); }} /> :
                  <CardAction label="Set up links" appearance="primary" onPress={() => { setSelecting(false); editCard(card); }} />}
                <CardAction label="Cancel" disabled={pending} onPress={() => setSelecting(false)} />
              </ScrollView>
            </GlassSurface>
          </SafeAreaView>
        </Modal>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingHorizontal: 20, paddingTop: 9 },
  content: { width: '100%', maxWidth: 530, alignSelf: 'center', gap: 16 },
  masthead: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  wordmark: { flexGrow: 1, flexShrink: 1, fontSize: 25, fontWeight: '900', letterSpacing: -1.4, color: theme.colors.brandMark },
  headingBlock: { gap: 4, paddingLeft: 4 },
  title: { fontSize: 30, fontWeight: '800', color: theme.colors.text },
  accent: { width: 22, height: 3, borderRadius: 2, backgroundColor: theme.colors.accent },
  subtitle: { ...theme.typography.body, color: theme.colors.textMuted, marginTop: 2 },
  sharing: { gap: 10 },
  segments: { flexDirection: 'row', padding: 3, borderRadius: 28, borderWidth: 1, borderColor: theme.glass.border,
    backgroundColor: theme.cardDeck.control, gap: 3, marginHorizontal: 6 },
  linkPanel: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', padding: 8, paddingHorizontal: 12,
    gap: 10, borderRadius: 17, borderWidth: 1, borderColor: theme.glass.border, backgroundColor: theme.cardDeck.control },
  linkLabel: { flexGrow: 1, flexShrink: 1, gap: 3 },
  choose: { borderRadius: 22, minHeight: 44, alignSelf: 'center' },
  muted: { ...theme.typography.secondary, color: theme.colors.textMuted },
  strong: { ...theme.typography.body, fontWeight: '700', color: theme.colors.text },
  invalid: { gap: 8 },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.58)', padding: 12 },
  sheet: { maxHeight: '94%', width: '100%', maxWidth: 530, alignSelf: 'center' },
  sheetContent: { gap: 9, padding: 18 },
});
