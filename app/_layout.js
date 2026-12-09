import React, { useEffect } from 'react';
import { View } from 'react-native';
import { DarkTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useFonts, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold } from '@expo-google-fonts/manrope';
import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { SessionProvider, useSession } from '../src/lib/session';
import { SheetHost } from '../src/ui/Sheet';
import { ToastHost } from '../src/ui/Toast';
import { C } from '../src/theme/tokens';

SplashScreen.preventAutoHideAsync().catch(() => {});
SystemUI.setBackgroundColorAsync(C.ink0).catch(() => {});

const theme = {
  ...DarkTheme,
  colors: { ...DarkTheme.colors, background: C.ink0, card: C.ink1, text: C.text1, border: C.line1, primary: C.gold400, notification: C.gold400 },
};

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold,
    Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold,
  });
  return (
    <SafeAreaProvider>
      <SessionProvider>
        <Gate fontsReady={fontsLoaded || !!fontError} />
      </SessionProvider>
    </SafeAreaProvider>
  );
}

function Gate({ fontsReady }) {
  const { ready, prefs } = useSession();
  const show = ready && fontsReady;
  useEffect(() => { if (show) SplashScreen.hideAsync().catch(() => {}); }, [show]);
  if (!show) return null; // the native splash stays up while data and fonts load
  return (
    <ThemeProvider value={theme}>
      <View style={{ flex: 1, backgroundColor: C.ink0 }}>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink0 }, animation: prefs.reduceMotion ? 'none' : 'default' }} />
        <SheetHost />
        <ToastHost />
      </View>
    </ThemeProvider>
  );
}
