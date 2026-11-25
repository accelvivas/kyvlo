import { Component, Suspense, type ReactNode } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';

import { GlassAction } from '@/components/common/GlassAction';
import { leaveRoute } from '@/components/common/RecordShell';
import { ScreenState } from '@/components/common/ScreenState';
import { theme } from '@/constants/theme';
import { DATABASE_NAME, migrateDatabase } from '@/db/client';

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: theme.colors.accent, background: theme.colors.background, card: theme.colors.surface, text: theme.colors.text, border: theme.colors.border, notification: theme.colors.accent },
};

export const unstable_settings = { anchor: '(tabs)' };

export default function RootLayout() {
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="light" />
      <DatabaseErrorBoundary>
        <Suspense fallback={<StartupState loading />}>
          <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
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
          </SQLiteProvider>
        </Suspense>
      </DatabaseErrorBoundary>
    </ThemeProvider>
  );
}

class DatabaseErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) {
      return <StartupState />;
    }

    return this.props.children;
  }
}

function StartupState({ loading = false }: { loading?: boolean }) {
  return (
    <SafeAreaView style={{ flex: 1, justifyContent: 'center', padding: theme.spacing.lg, backgroundColor: theme.colors.background }}>
      {loading ? <ScreenState kind="loading" title="Preparing KYVLO" detail="Opening offline storage." /> :
        <ScreenState kind="error" title="Unable to open KYVLO" detail="Restart the app to try opening your local wallet again." />}
    </SafeAreaView>
  );
}
