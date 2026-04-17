import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fontSize, borderRadius } from '../theme';
import type { Stats } from '../types';

interface Props {
  stats: Stats;
}

const statItems = [
  { key: 'auto' as const, label: 'done', color: colors.zoneAuto },
  { key: 'review' as const, label: 'to approve', color: colors.zoneReview },
  { key: 'insights' as const, label: 'insights', color: colors.zoneInfo },
];

export function StatsBar({ stats }: Props) {
  return (
    <View style={styles.container}>
      {statItems.map((s) => (
        <View key={s.key} style={styles.stat}>
          <View style={[styles.dot, { backgroundColor: s.color }]} />
          <Text style={styles.label}>
            <Text style={[styles.value, { color: s.color }]}>{stats[s.key]}</Text>
            {' '}{s.label}
          </Text>
        </View>
      ))}
      <View style={styles.stat}>
        <View style={[styles.dot, { backgroundColor: colors.zoneAuto }]} />
        <Text style={styles.label}>
          <Text style={[styles.value, { color: colors.zoneAuto }]}>${stats.saved}</Text>
          {' '}saved
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    paddingVertical: 8,
    paddingHorizontal: 16,
    gap: 6,
    borderBottomWidth: 1,
    borderBottomColor: colors.dividerLight,
    flexWrap: 'wrap',
  },
  stat: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 3,
    paddingHorizontal: 8,
    backgroundColor: colors.dividerLight,
    borderRadius: borderRadius.md,
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: 3,
  },
  label: {
    fontSize: fontSize.sm,
    color: colors.textTertiary,
  },
  value: {
    fontWeight: '700',
  },
});
