import { setStringAsync } from 'expo-clipboard';
import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';

import { GlassAction } from '@/components/common/GlassAction';
import { SafeLinkModal } from '@/components/scan/SafeLinkModal';
import { theme } from '@/constants/theme';
import type { SavedContact } from '@/types/models';
import { confirmCardSave } from '@/utils/cardHaptics';
import { contactInitials, contactSocialActions, exportContact, webContactLink } from '@/utils/contactWallet';
import { scanDisplayText } from '@/utils/scanSession';
import type { LinkDestination } from '@/utils/urlSecurity';

export function ContactDetail({ contact, onEdit, onDelete, deleting }: {
  contact: SavedContact; onEdit: () => void; onDelete: () => void; deleting: boolean;
}) {
  const [link, setLink] = useState<LinkDestination>();
  const [notice, setNotice] = useState<{ message: string; social?: string; error?: boolean }>();
  const [exporting, setExporting] = useState(false);
  const focused = useRef(false);
  const activeLink = useRef<LinkDestination | undefined>(undefined);
  const exportingLock = useRef(false);
  const copyingLock = useRef(false);
  const closeLink = useCallback(() => { activeLink.current = undefined; setLink(undefined); }, []);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    const stateListener = AppState.addEventListener('change', (state) => {
      if (state !== 'active') closeLink();
    });
    return () => {
      focused.current = false;
      stateListener.remove();
      closeLink();
    };
  }, [closeLink]));

  const websites = [...new Set([contact.primaryUrl, ...contact.vcardDetails?.urls ?? []])].flatMap((value) => {
    const destination = webContactLink(value);
    return destination ? [destination] : [];
  });
  const socials = contactSocialActions(contact.socials);
  const phones = [...new Set([contact.phone, ...contact.vcardDetails?.phones ?? []])].filter(Boolean);
  const emails = [...new Set([contact.email, ...contact.vcardDetails?.emails ?? []])].filter(Boolean);
  const busy = deleting || exporting;

  function preview(destination: LinkDestination) {
    if (!focused.current || AppState.currentState !== 'active') return;
    activeLink.current = destination;
    setLink(destination);
  }

  async function copy(platform: string, label: string, handle: string) {
    if (copyingLock.current || !focused.current || AppState.currentState !== 'active') return;
    copyingLock.current = true;
    let copied = false;
    try { copied = await setStringAsync(handle); }
    catch { /* Show the same retryable feedback below. */ }
    finally { copyingLock.current = false; }
    if (!focused.current) return;
    if (copied) confirmCardSave();
    setNotice({ message: copied ? label + ' handle copied.' : 'Couldn’t copy the handle.', social: platform, error: !copied });
  }

  async function exportToPhone() {
    if (exportingLock.current || !focused.current || AppState.currentState !== 'active') return;
    exportingLock.current = true;
    setExporting(true);
    setNotice(undefined);
    const present = Platform.OS === 'android' || Platform.OS === 'ios';
    const result = await exportContact(contact, present ? async (data) => {
      const { Contact } = await import('expo-contacts');
      if (!focused.current || AppState.currentState !== 'active') return false;
      return Contact.presentCreateForm(data);
    } : undefined);
    exportingLock.current = false;
    setExporting(false);
    if (!focused.current) return;
    if (result === 'created') confirmCardSave();
    const message = {
      created: 'Saved to Phone Contacts.',
      canceled: 'Phone contact export canceled.',
      denied: 'The device denied or restricted access to the contact form.',
      unavailable: 'The native contact form is unavailable on this device.',
    }[result];
    setNotice({ message, error: result === 'denied' || result === 'unavailable' });
  }

  return (
    <View style={styles.content}>
      <View style={styles.identity}>
        <View style={styles.avatar} accessible={false} importantForAccessibility="no-hide-descendants">
          <Text style={styles.initials}>{contactInitials(contact.fullName)}</Text>
        </View>
        <Text accessibilityRole="header" style={styles.name}>{scanDisplayText(contact.fullName)}</Text>
        {contact.subtitle && <Text style={styles.muted}>{scanDisplayText(contact.subtitle)}</Text>}
        <Text style={styles.tag}>{contact.categoryTag}</Text>
      </View>
      <View style={styles.actions}>
        <GlassAction label={exporting ? 'Opening Phone Contacts…' : 'Export to Phone Contacts'} primary disabled={busy}
          onPress={() => { void exportToPhone(); }} />
        <GlassAction label="Edit contact" disabled={busy} onPress={onEdit} />
      </View>
      <Text style={styles.muted}>Context notes stay in Kyvlo.</Text>
      {notice && !notice.social && (
        <Text style={notice.error ? styles.error : styles.muted} accessibilityLiveRegion="polite">{notice.message}</Text>
      )}
      {phones.map((phone) => phone && <ContactValue key={'phone-' + phone} label="Phone" value={phone} />)}
      {emails.map((email) => email && <ContactValue key={'email-' + email} label="Email" value={email} />)}
      {websites.map((destination, index) => (
        <View key={destination.href + index} style={styles.row}>
          <ContactValue label="Website" value={destination.preview} />
          <View style={styles.actions}><GlassAction label={'Open link to ' + destination.preview}
            disabled={busy} onPress={() => preview(destination)} /></View>
        </View>
      ))}
      {socials.map(({ platform, label, handle, destination }) => (
        <View key={platform} style={styles.row}>
          <ContactValue label={label} value={handle} />
          <View style={styles.actions}>
            <GlassAction label={'Copy ' + label + ' handle'} disabled={busy} onPress={() => { void copy(platform, label, handle); }} />
            {destination && <GlassAction label={'Open ' + label + ' link'} disabled={busy} onPress={() => preview(destination)} />}
          </View>
          {notice?.social === platform && (
            <Text style={notice.error ? styles.error : styles.muted} accessibilityLiveRegion="polite">{notice.message}</Text>
          )}
        </View>
      ))}
      {contact.note?.trim() && <ContactValue label="Context note" value={contact.note} />}
      <View style={styles.actions}>
        <GlassAction label={deleting ? 'Deleting…' : 'Delete from Kyvlo'} disabled={busy} onPress={onDelete} />
      </View>
      {link && <SafeLinkModal destination={link} onClose={closeLink}
        isCurrent={() => focused.current && AppState.currentState === 'active' && activeLink.current === link} />}
    </View>
  );
}

function ContactValue({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.muted}>{label}</Text>
      <Text selectable style={styles.value}>{scanDisplayText(value)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  content: { gap: theme.spacing.md },
  identity: { alignItems: 'center', gap: theme.spacing.xs, marginBottom: theme.spacing.sm },
  avatar: { minWidth: 60, minHeight: 60, padding: theme.spacing.compact, borderRadius: theme.radius.lg,
    alignItems: 'center', justifyContent: 'center', backgroundColor: theme.colors.surfaceRaised },
  initials: { ...theme.typography.heading, color: theme.colors.text },
  name: { ...theme.typography.largeTitle, color: theme.colors.text, textAlign: 'center' },
  tag: { ...theme.typography.secondary, color: theme.colors.accent },
  muted: { ...theme.typography.secondary, color: theme.colors.textMuted },
  error: { ...theme.typography.secondary, color: theme.colors.error },
  value: { ...theme.typography.body, color: theme.colors.text },
  row: { gap: theme.spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.xs },
});
