import { Component, Suspense, type ReactNode } from 'react';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { SQLiteProvider } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';

import { theme } from '@/constants/theme';
import { DATABASE_NAME, migrateDatabase } from '@/db/client';

const navigationTheme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, primary: theme.colors.accent, background: theme.colors.background, card: theme.colors.surface, text: theme.colors.text, border: theme.colors.border, notification: theme.colors.accent },
};

export default function RootLayout() {
  return (
    <ThemeProvider value={navigationTheme}>
      <StatusBar style="light" />
      <DatabaseErrorBoundary>
        <Suspense fallback={<DatabaseState title="Preparing KYVLO" detail="Initializing offline storage…" loading />}>
          <SQLiteProvider databaseName={DATABASE_NAME} onInit={migrateDatabase} useSuspense>
            <Stack screenOptions={{ contentStyle: { backgroundColor: theme.colors.background }, headerStyle: { backgroundColor: theme.colors.surface }, headerTintColor: theme.colors.text, headerShadowVisible: false }}>
              <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
              <Stack.Screen name="card/[id]" options={{ title: 'Card' }} />
              <Stack.Screen name="vault/add" options={{ title: 'Add QR' }} />
              <Stack.Screen name="vault/view/[id]" options={{ title: 'QR Details' }} />
              <Stack.Screen name="contacts/index" options={{ title: 'Contacts' }} />
              <Stack.Screen name="contacts/[id]" options={{ title: 'Contact' }} />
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
      return (
        <DatabaseState
          title="Unable to open KYVLO"
          detail="Restart the app to try opening your local wallet again."
        />
      );
    }

    return this.props.children;
  }
}

function DatabaseState({ title, detail, loading = false }: { title: string; detail: string; loading?: boolean }) {
  return (
    <View style={styles.state}>
      {loading ? <ActivityIndicator color={theme.colors.accent} /> : null}
      <Text style={styles.stateTitle}>{title}</Text>
      <Text style={styles.stateDetail}>{detail}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  state: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.sm, padding: theme.spacing.lg, backgroundColor: theme.colors.background },
  stateTitle: { ...theme.typography.heading, color: theme.colors.text, textAlign: 'center' },
  stateDetail: { ...theme.typography.body, color: theme.colors.textMuted, maxWidth: 420, textAlign: 'center' },
});
