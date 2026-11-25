import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { theme } from '@/constants/theme';

export function ScanReviewSheet({ title, children, onClose, onScanAgain, busy = false }: {
  title: string; children: ReactNode; onClose: () => void; onScanAgain?: () => void; busy?: boolean;
}) {
  return (
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={() => { if (!busy) onClose(); }}>
      <SafeAreaView style={styles.page} accessibilityViewIsModal>
        <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag">
            <View style={styles.content}>
              <Text accessibilityRole="header" style={styles.title}>{title}</Text>
              {children}
              <View style={styles.actions}>
                {onScanAgain && <GlassAction label="Scan Again" disabled={busy} onPress={onScanAgain} />}
                <GlassAction label={onScanAgain ? 'Close review' : 'Cancel'} disabled={busy} onPress={onClose} />
              </View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  fill: { flex: 1 },
  scroll: { padding: theme.spacing.lg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: theme.spacing.md },
  title: { ...theme.typography.largeTitle, color: theme.colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginTop: theme.spacing.lg },
});
