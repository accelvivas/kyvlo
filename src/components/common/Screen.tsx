import { useContext, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { theme } from '@/constants/theme';

import { GlassTabContext, GlassTabScene } from './GlassTabScene';

type Props = {
  title?: string;
  description?: string;
  variant?: 'detail' | 'tab' | 'brandedTab';
  headerAction?: ReactNode;
  keyboard?: boolean;
  captureForTabBlur?: boolean;
  backgroundColor?: string;
  children?: ReactNode;
};

const logo = require('../../../assets/images/KYVLO LOGO.png');

export function Screen({
  title, description, variant = 'detail', headerAction, keyboard = false,
  captureForTabBlur = true, backgroundColor = theme.colors.background, children,
}: Props) {
  const isTab = variant !== 'detail';
  const glassTab = useContext(GlassTabContext);

  const content = (
    <ScrollView
      contentContainerStyle={[
        styles.scrollContent,
        isTab && glassTab && { paddingBottom: glassTab.bottomInset + theme.spacing.lg },
      ]}
      scrollIndicatorInsets={isTab && glassTab ? { bottom: glassTab.bottomInset } : undefined}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
    >
      <View style={styles.content}>
        {variant === 'brandedTab' && (
          <View style={styles.masthead}>
            <View style={styles.logoFrame}>
              <Image source={logo} resizeMode="contain" style={styles.logo} accessible={false} />
            </View>
            <Text style={styles.brandName}>Kyvlo</Text>
            {headerAction}
          </View>
        )}
        {title && <Text accessibilityRole="header" style={[styles.title, isTab && theme.typography.largeTitle]}>{title}</Text>}
        {description && <Text style={styles.description}>{description}</Text>}
        {children}
      </View>
    </ScrollView>
  );
  const screen = (
    <SafeAreaView style={[styles.safeArea, { backgroundColor }]} edges={isTab ? ['top', 'left', 'right'] : ['bottom', 'left', 'right']}>
      {keyboard && Platform.OS === 'ios' ? (
        <KeyboardAvoidingView style={styles.fill} behavior="padding">{content}</KeyboardAvoidingView>
      ) : content}
    </SafeAreaView>
  );

  return isTab && glassTab && captureForTabBlur ? (
    <GlassTabScene registerTarget={glassTab.registerTarget}>{screen}</GlassTabScene>
  ) : screen;
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: theme.colors.background },
  fill: { flex: 1 },
  scrollContent: { paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.lg },
  content: { width: '100%', maxWidth: 560, alignSelf: 'center' },
  masthead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.sm,
    borderBottomColor: theme.colors.border,
    borderBottomWidth: theme.border.width,
    paddingBottom: theme.spacing.md,
    marginBottom: theme.spacing.lg,
  },
  logoFrame: {
    width: theme.spacing.lg,
    height: theme.spacing.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // The supplied square PNG has transparent padding around the mark.
  logo: { width: 52, aspectRatio: 1, tintColor: theme.colors.brandMark },
  brandName: { ...theme.typography.heading, color: theme.colors.text, flexGrow: 1, flexShrink: 1 },
  title: { ...theme.typography.title, color: theme.colors.text },
  description: { ...theme.typography.body, color: theme.colors.textMuted, marginTop: theme.spacing.sm, maxWidth: 420 },
});
