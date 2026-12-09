import React from 'react';
import { Redirect, Stack } from 'expo-router';
import { useSession } from '../../src/lib/session';
import { C } from '../../src/theme/tokens';

// Everything inside (app) needs a signed-in user.
export default function AppLayout() {
  const { user, prefs } = useSession();
  if (!user) return <Redirect href="/sign-in" />;
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: C.ink0 }, animation: prefs.reduceMotion ? 'none' : 'default' }} />;
}
