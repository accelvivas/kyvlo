import { Component, Suspense, useCallback, useEffect, useState, type ReactNode } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { leaveRoute } from '@/components/common/RecordShell';
import { ScreenState } from '@/components/common/ScreenState';
import { hasStartedIntro, KyvloIntro } from '@/components/intro/KyvloIntro';
import { theme } from '@/constants/theme';
import { DATABASE_NAME, migrateDatabase } from '@/db/client';

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: theme.colors.accent, background: theme.colors.background, card: theme.colors.surface, text: theme.colors.text, border: theme.colors.border, notification: theme.colors.accent },
};

export const unstable_settings = { anchor: '(tabs)' };

async function initializeDatabase(database: SQLiteDatabase) {
  try {
    await migrateDatabase(database);
  } catch {
    await database.closeAsync().catch(() => {});
    throw new Error('Unable to initialize offline storage.');
  }
}

export default function RootLayout() {
  const [intro, setIntro] = useState(() => !hasStartedIntro());
  const [startupFailed, setStartupFailed] = useState(false);
  const dismissIntro = useCallback(() => setIntro(false), []);
  const reportStartupFailure = useCallback(() => setStartupFailed(true), []);
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="light" />
      <View style={styles.root}>
        <View style={styles.app} accessibilityElementsHidden={intro} importantForAccessibility={intro ? 'no-hide-descendants' : 'auto'}>
          <DatabaseErrorBoundary onFailure={reportStartupFailure} />
        </View>
        {intro && <KyvloIntro skip={startupFailed} onFinish={dismissIntro} />}
      </View>
    </ThemeProvider>
  );
}

function WalletStack() {
  return (
    <Stack screenOptions={{ contentStyle: { backgroundColor: theme.colors.background }, headerStyle: { backgroundColor: theme.colors.surface }, headerTintColor: theme.colors.text, headerShadowVisible: false }}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="card/[id]" options={{ title: 'Edit Card' }} />
      <Stack.Screen name="vault/add" options={{
        title: 'Add QR', presentation: 'modal', gestureEnabled: true, headerBackVisible: false,
        headerRight: () => <GlassAction label="Close" onPress={() => leaveRoute('/vault')} />,
      }} />
      <Stack.Screen name="vault/view/[id]" options={{ title: 'QR Details', presentation: 'card' }} />
      <Stack.Screen name="contacts/index" options={{ title: 'Contacts', presentation: 'card' }} />
      <Stack.Screen name="contacts/[id]" options={{ title: 'Contact', presentation: 'card' }} />
      <Stack.Screen name="+not-found" options={{ title: 'Page unavailable' }} />
    </Stack>
  );
}

function RetryDatabase() {
  const [loading, setLoading] = useState(true);
  const onReady = useCallback(() => setLoading(false), []);
  return <>
    <SQLiteProvider databaseName={DATABASE_NAME} onInit={initializeDatabase}>
      <Ready onReady={onReady}><WalletStack /></Ready>
    </SQLiteProvider>
    {loading && <View style={StyleSheet.absoluteFill}><StartupState loading /></View>}
  </>;
}

function Ready({ onReady, children }: { onReady: () => void; children: ReactNode }) {
  useEffect(onReady, [onReady]);
  return children;
}

class DatabaseErrorBoundary extends Component<{ onFailure: () => void }, { failed: boolean; attempt: number }> {
  state = { failed: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() { this.props.onFailure(); }

  render() {
    if (this.state.failed) {
      return <StartupState retry={() => this.setState(({ attempt }) => ({ failed: false, attempt: attempt + 1 }))} />;
    }

    // The Suspense provider caches its rejected open promise. A retry uses a fresh
    // provider instance through the non-Suspense path, with the same database name.
    if (this.state.attempt) return <RetryDatabase key={this.state.attempt} />;
    return <Suspense fallback={<StartupState loading />}>
      <SQLiteProvider databaseName={DATABASE_NAME} onInit={initializeDatabase} useSuspense>
        <WalletStack />
      </SQLiteProvider>
    </Suspense>;
  }
}

function StartupState({ loading = false, retry }: { loading?: boolean; retry?: () => void }) {
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: theme.spacing.lg, backgroundColor: theme.colors.background }}>
      {loading ? <ScreenState kind="loading" title="Preparing KYVLO" detail="Opening offline storage." /> :
        <ScreenState kind="error" title="Unable to open KYVLO" detail="Try opening your local wallet again."
          action={retry ? { label: 'Retry', onPress: retry } : undefined} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000000' },
  app: { flex: 1, backgroundColor: theme.colors.background },
});
