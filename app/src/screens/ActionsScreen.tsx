import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { colors, fontSize } from '../theme';

export function ActionsScreen() {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>Actions</Text>
      <Text style={styles.subtitle}>Your action history will appear here</Text>
    </View>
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
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#fff',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: fontSize.base,
    color: colors.textTertiary,
  },
});
