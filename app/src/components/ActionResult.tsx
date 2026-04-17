import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { colors, fontSize, borderRadius } from '../theme';
import type { ActionResult as ActionResultType, Zone } from '../types';

const zoneColors: Record<Zone, { color: string; label: string }> = {
  auto:   { color: colors.zoneAuto,   label: 'Done' },
  review: { color: colors.zoneReview, label: 'Approve' },
  info:   { color: colors.zoneInfo,   label: 'Insight' },
};

interface Props {
  result: ActionResultType;
  index: number;
}

export function ActionResultRow({ result, index }: Props) {
  const zone = zoneColors[result.z];

  return (
    <Animated.View
      entering={FadeInUp.delay(index * 50).duration(150)}
      style={[
        styles.container,
        {
          backgroundColor: `${zone.color}08`,
          borderColor: `${zone.color}18`,
        },
      ]}
    >
      <Text style={styles.icon}>{result.icon}</Text>
      <Text style={[styles.text, { color: zone.color }]}>{result.t}</Text>
      <View style={[styles.badge, { backgroundColor: `${zone.color}15` }]}>
        <Text style={[styles.badgeText, { color: zone.color }]}>{zone.label}</Text>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 5,
    paddingHorizontal: 9,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  icon: {
    fontSize: 13,
  },
  text: {
    fontSize: fontSize.md,
    fontWeight: '500',
    flex: 1,
    lineHeight: 15,
  },
  badge: {
    paddingVertical: 2,
    paddingHorizontal: 5,
    borderRadius: borderRadius.sm,
  },
  badgeText: {
    fontSize: fontSize.micro,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
});
