import type { ReactNode } from 'react';
import { Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { theme } from '@/constants/theme';

export function ScanReviewSheet({ title, children, onClose, onScanAgain }: {
  title: string; children: ReactNode; onClose: () => void; onScanAgain: () => void;
}) {
  return (
    <Modal visible animationType="none" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaView style={styles.page} accessibilityViewIsModal>
        <ScrollView contentContainerStyle={styles.scroll}>
          <View style={styles.content}>
            <Text accessibilityRole="header" style={styles.title}>{title}</Text>
            {children}
            <View style={styles.actions}>
              <GlassAction label="Scan Again" onPress={onScanAgain} />
              <GlassAction label="Close review" onPress={onClose} />
            </View>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.background },
  scroll: { padding: theme.spacing.lg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center', gap: theme.spacing.md },
  title: { ...theme.typography.largeTitle, color: theme.colors.text },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm, marginTop: theme.spacing.lg },
});
