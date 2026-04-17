import React, { useState, useEffect, useRef, useCallback } from 'react';
import { View, Text, FlatList, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize, borderRadius } from '../theme';
import { SignalCard } from '../components/SignalCard';
import { StatsBar } from '../components/StatsBar';
import { VoiceFAB } from '../components/VoiceFAB';
import { ThinkingDots } from '../components/ThinkingDots';
import { DEMO_SIGNALS } from '../constants';
import type { Signal, Stats } from '../types';

export function FeedScreen() {
  const [signals, setSignals] = useState<Signal[]>([]);
  const [stats, setStats] = useState<Stats>({ auto: 0, review: 0, insights: 0, saved: 0 });
  const flatListRef = useRef<FlatList>(null);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    DEMO_SIGNALS.forEach((sig) => {
      timers.push(
        setTimeout(() => {
          setSignals((p) => [...p, sig]);

          // Update stats after this signal's animations complete
          const totalDelay = sig.thinking.length * 600 + 400 + sig.results.length * 350;
          timers.push(
            setTimeout(() => {
              const a = sig.results.filter((r) => r.z === 'auto').length;
              const rv = sig.results.filter((r) => r.z === 'review').length;
              const ins = sig.results.filter((r) => r.z === 'info').length;
              const money = sig.id === 5 ? 300 : sig.id === 8 ? 2.40 : 0;
              setStats((p) => ({
                auto: p.auto + a,
                review: p.review + rv,
                insights: p.insights + ins,
                saved: Math.round((p.saved + money) * 100) / 100,
              }));
            }, totalDelay)
          );
        }, sig.delay)
      );
    });

    return () => timers.forEach(clearTimeout);
  }, []);

  // Auto-scroll to bottom when new signals arrive
  useEffect(() => {
    if (signals.length > 0) {
      setTimeout(() => {
        flatListRef.current?.scrollToEnd({ animated: true });
      }, 100);
    }
  }, [signals.length]);

  const renderItem = useCallback(({ item }: { item: Signal }) => (
    <SignalCard item={item} />
  ), []);

  const keyExtractor = useCallback((item: Signal) => item.id.toString(), []);

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <LinearGradient
            colors={[colors.gradientStart, colors.gradientEnd]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.headerLogo}
          >
            <Text style={styles.headerLogoText}>A</Text>
          </LinearGradient>
          <Text style={styles.headerTitle}>ALREADY</Text>
        </View>
        <View style={styles.headerRight}>
          <PulsingDot />
          <Text style={styles.thinkingLabel}>THINKING</Text>
        </View>
      </View>

      {/* Stats */}
      <StatsBar stats={stats} />

      {/* Feed */}
      {signals.length === 0 ? (
        <View style={styles.emptyState}>
          <ThinkingDots />
          <Text style={styles.emptyText}>Watching everything...</Text>
        </View>
      ) : (
        <FlatList
          ref={flatListRef}
          data={signals}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          contentContainerStyle={styles.feedContent}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Voice FAB */}
      <VoiceFAB />
    </View>
  );
}

function PulsingDot() {
  const opacity = useSharedValue(0.4);

  useEffect(() => {
    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000 }),
        withTiming(0.4, { duration: 1000 })
      ),
      -1,
      false
    );
  }, []);

  const style = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={[styles.pulsingDot, style]} />
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  headerLogo: {
    width: 24,
    height: 24,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogoText: {
    fontSize: 10,
    fontWeight: '800',
    color: '#fff',
  },
  headerTitle: {
    fontSize: fontSize.lg,
    fontWeight: '700',
    color: '#fff',
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  pulsingDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.zoneAuto,
  },
  thinkingLabel: {
    fontSize: fontSize.xs,
    color: colors.zoneAuto,
    fontWeight: '700',
  },
  feedContent: {
    padding: 16,
    paddingBottom: 80,
  },
  emptyState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 60,
  },
  emptyText: {
    fontSize: fontSize.base,
    color: colors.textMuted,
    marginTop: 12,
  },
});
