import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { colors, fontSize, borderRadius, spacing } from '../theme';
import { ThinkingDots } from './ThinkingDots';
import { ActionResultRow } from './ActionResult';
import type { Signal, ActionResult } from '../types';

interface Props {
  item: Signal;
}

export function SignalCard({ item }: Props) {
  const [thinkIdx, setThinkIdx] = useState(0);
  const [results, setResults] = useState<ActionResult[]>([]);
  const [done, setDone] = useState(false);

  useEffect(() => {
    const timers: ReturnType<typeof setTimeout>[] = [];

    // Stream thinking lines
    item.thinking.forEach((_, i) => {
      timers.push(setTimeout(() => setThinkIdx(i + 1), (i + 1) * 600));
    });

    // Stream results after thinking
    const thinkTime = item.thinking.length * 600 + 400;
    item.results.forEach((_, i) => {
      timers.push(
        setTimeout(() => {
          setResults((p) => [...p, item.results[i]]);
          if (i === item.results.length - 1) setDone(true);
        }, thinkTime + i * 350)
      );
    });

    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <Animated.View entering={FadeInUp.duration(350)} style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.iconBox}>
          <Text style={styles.iconText}>{item.icon}</Text>
        </View>
        <View style={styles.headerContent}>
          <View style={styles.headerRow}>
            <Text style={styles.source}>{item.src}</Text>
            {item.badge && (
              <View style={[styles.badgeBox, { borderColor: `${item.badgeColor}25`, backgroundColor: `${item.badgeColor}15` }]}>
                <Text style={[styles.badgeText, { color: item.badgeColor }]}>{item.badge}</Text>
              </View>
            )}
          </View>
          <Text style={styles.signal}>{item.sig}</Text>
        </View>
      </View>

      {/* Thinking */}
      <View style={styles.thinkingContainer}>
        {item.thinking.slice(0, thinkIdx).map((t, i) => (
          <Animated.Text
            key={i}
            entering={FadeInUp.duration(150)}
            style={styles.thinkingLine}
          >
            ↳ {t}
          </Animated.Text>
        ))}
        {!done && thinkIdx >= item.thinking.length && results.length < item.results.length && (
          <ThinkingDots />
        )}
      </View>

      {/* Results */}
      {results.length > 0 && (
        <View style={styles.resultsContainer}>
          {results.map((r, i) => (
            <ActionResultRow key={i} result={r} index={i} />
          ))}
        </View>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginBottom: 18,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 6,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: borderRadius.xl,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.surfaceBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconText: {
    fontSize: 15,
  },
  headerContent: {
    flex: 1,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
  },
  source: {
    fontSize: fontSize.sm,
    fontWeight: '700',
    color: colors.textLabel,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  badgeBox: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
    borderWidth: 1,
  },
  badgeText: {
    fontSize: fontSize.tiny,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  signal: {
    fontSize: fontSize.base,
    color: colors.textSecondary,
    fontWeight: '500',
    marginTop: 2,
    lineHeight: 18,
  },
  thinkingContainer: {
    marginLeft: 44,
    marginBottom: 4,
  },
  thinkingLine: {
    fontSize: fontSize.smd,
    color: 'rgba(99,102,241,0.45)',
    fontFamily: 'monospace',
    lineHeight: 18,
  },
  resultsContainer: {
    marginLeft: 44,
    gap: 3,
  },
});
