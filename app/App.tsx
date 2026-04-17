import React, { useEffect, useState } from 'react';
import { Text } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { JarvisScreen } from './src/screens/JarvisScreen';
import { FeedScreen } from './src/screens/FeedScreen';
import { ActionsScreen } from './src/screens/ActionsScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { CaregiverScreen } from './src/screens/CaregiverScreen';
import { ADHDScreen } from './src/screens/ADHDScreen';
import { initWakeWord, wakeWord } from './src/services/wakeWord';
import { voice } from './src/services/voice';
import { sensors } from './src/services/sensors';
import { registerAmbientProcessing, defaultTick } from './src/services/ambientProcessing';
import { touch as deadManTouch } from './src/services/deadManClient';
import { watchCompanion } from './src/services/watchCompanion';
import { audioStreaming } from './src/services/audioStreaming';

const Tab = createBottomTabNavigator();

const darkTheme = {
  dark: true,
  colors: {
    primary: '#6366F1',
    background: '#050508',
    card: '#0A0A0F',
    text: '#FFFFFF',
    border: 'rgba(255,255,255,0.06)',
    notification: '#FF375F',
  },
  fonts: {
    regular: { fontFamily: 'System', fontWeight: '400' as const },
    medium: { fontFamily: 'System', fontWeight: '500' as const },
    bold: { fontFamily: 'System', fontWeight: '700' as const },
    heavy: { fontFamily: 'System', fontWeight: '900' as const },
  },
};

function TabIcon({ icon, focused }: { icon: string; focused: boolean }) {
  return (
    <Text style={{ fontSize: 20, opacity: focused ? 1 : 0.4 }}>{icon}</Text>
  );
}

export default function App() {
  const [phase, setPhase] = useState<'onboarding' | 'app'>('onboarding');

  // Wire the always-listening Jarvis flow + ambient services once onboarding completes.
  // Wake word → chime → start STT → Claude → TTS → back to idle.
  // Sensors fuse in the background. Watch stays synced. Dead-man touches on activity.
  useEffect(() => {
    if (phase !== 'app') return;

    let cancelled = false;
    const USER_ID = 'demo-user';

    // 1. Wake word → voice loop
    const onWake = async () => {
      if (cancelled) return;
      console.log('[App] Wake word detected');
      void deadManTouch(USER_ID);
      try {
        await voice.startListening();
      } catch (err) {
        console.error('[App] startListening failed:', err);
      }
    };
    wakeWord.on('wake', onWake);
    void initWakeWord();

    // 2. Sensor fusion → auto-touch dead-man on any activity + react to falls
    const onActivity = () => void deadManTouch(USER_ID);
    sensors.on('activity_changed', onActivity);
    sensors.on('fall_detected', (e: unknown) => {
      console.warn('[App] FALL DETECTED', e);
      // TODO: surface an emergency approval card
    });
    void sensors.start();

    // 3. Ambient background fetch (iOS Background Fetch / Android foreground)
    void registerAmbientProcessing(defaultTick).then(r =>
      console.log('[App] Ambient processing:', r.registered ? 'ready' : r.reason)
    );

    // 4. Watch companion sync (best-effort — no-op without native module)
    const watchUnsub = watchCompanion.subscribe(cmd => {
      console.log('[App] Watch command:', cmd);
      if (cmd.type === 'wake') onWake();
    });

    // 5. VAD-driven interruption — user speaks → stop TTS immediately
    const onVAD = (detected: boolean) => {
      if (detected && audioStreaming.isSpeaking()) audioStreaming.interrupt();
    };
    audioStreaming.onVoiceActivity(onVAD);

    return () => {
      cancelled = true;
      wakeWord.off('wake', onWake);
      sensors.off('activity_changed', onActivity);
      void wakeWord.stop();
      void voice.cancelListening();
      sensors.stop();
      watchUnsub();
      watchCompanion.teardown();
    };
  }, [phase]);

  if (phase === 'onboarding') {
    return (
      <>
        <StatusBar style="light" />
        <OnboardingScreen onComplete={() => setPhase('app')} />
      </>
    );
  }

  return (
    <>
      <StatusBar style="light" />
      <NavigationContainer theme={darkTheme}>
        <Tab.Navigator
          screenOptions={{
            headerShown: false,
            tabBarStyle: {
              backgroundColor: '#0A0A0F',
              borderTopColor: 'rgba(255,255,255,0.04)',
              borderTopWidth: 1,
              height: 80,
              paddingBottom: 24,
              paddingTop: 8,
            },
            tabBarActiveTintColor: '#6366F1',
            tabBarInactiveTintColor: 'rgba(255,255,255,0.3)',
            tabBarLabelStyle: {
              fontSize: 10,
              fontWeight: '600',
            },
          }}
        >
          <Tab.Screen
            name="Already"
            component={JarvisScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="〰" focused={focused} />,
              tabBarLabel: 'Already',
            }}
          />
          <Tab.Screen
            name="Dashboard"
            component={FeedScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="◉" focused={focused} />,
              tabBarLabel: 'Dashboard',
            }}
          />
          <Tab.Screen
            name="Actions"
            component={ActionsScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="✓" focused={focused} />,
              tabBarLabel: 'Actions',
            }}
          />
          <Tab.Screen
            name="ADHD"
            component={ADHDScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="🧠" focused={focused} />,
              tabBarLabel: 'Focus',
            }}
          />
          <Tab.Screen
            name="Caregiver"
            component={CaregiverScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="🧓" focused={focused} />,
              tabBarLabel: 'Family',
            }}
          />
          <Tab.Screen
            name="Settings"
            component={SettingsScreen}
            options={{
              tabBarIcon: ({ focused }) => <TabIcon icon="⚙️" focused={focused} />,
            }}
          />
        </Tab.Navigator>
      </NavigationContainer>
    </>
  );
}
