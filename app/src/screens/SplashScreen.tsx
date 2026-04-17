import React, { useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  FadeIn,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize } from '../theme';

interface Props {
  onStart: () => void;
}

export function SplashScreen({ onStart }: Props) {
  const glow = useSharedValue(0.1);

  useEffect(() => {
    glow.value = withRepeat(
      withSequence(
        withTiming(0.25, { duration: 1500 }),
        withTiming(0.1, { duration: 1500 })
      ),
      -1,
      false
    );
  }, []);

  const glowStyle = useAnimatedStyle(() => ({
    shadowOpacity: glow.value,
  }));

  return (
    <TouchableOpacity
      style={styles.container}
      activeOpacity={0.9}
      onPress={onStart}
    >
      <Animated.View entering={FadeIn.duration(800)}>
        <Animated.View style={[styles.logoShadow, glowStyle]}>
          <LinearGradient
            colors={[colors.gradientStart, colors.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.logo}
          >
            <Text style={styles.logoText}>A</Text>
          </LinearGradient>
        </Animated.View>
      </Animated.View>

      <Animated.View entering={FadeIn.delay(300).duration(800)}>
        <Text style={styles.title}>ALREADY</Text>
        <Text style={styles.tagline}>Life, handled.</Text>
      </Animated.View>

      <Animated.View entering={FadeIn.delay(800).duration(800)}>
        <TouchableOpacity style={styles.demoButton} onPress={onStart} activeOpacity={0.7}>
          <LinearGradient
            colors={[colors.gradientStart, colors.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={styles.demoButtonGradient}
          >
            <Text style={styles.demoButtonText}>See ALREADY Think</Text>
          </LinearGradient>
        </TouchableOpacity>
      </Animated.View>

      <Animated.Text entering={FadeIn.delay(1200).duration(800)} style={styles.hint}>
        No signup required
      </Animated.Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  logoShadow: {
    shadowColor: colors.indigo,
    shadowOffset: { width: 0, height: 0 },
    shadowRadius: 40,
    elevation: 20,
    marginBottom: 24,
  },
  logo: {
    width: 64,
    height: 64,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logoText: {
    fontSize: 28,
    fontWeight: '900',
    color: '#fff',
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -1,
    textAlign: 'center',
    fontFamily: 'serif',
  },
  tagline: {
    fontSize: 14,
    color: colors.purple,
    fontStyle: 'italic',
    fontFamily: 'serif',
    marginTop: 4,
    textAlign: 'center',
    marginBottom: 40,
  },
  demoButton: {
    borderRadius: 12,
    overflow: 'hidden',
  },
  demoButtonGradient: {
    paddingVertical: 14,
    paddingHorizontal: 32,
    borderRadius: 12,
  },
  demoButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '700',
    textAlign: 'center',
  },
  hint: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 16,
  },
});
