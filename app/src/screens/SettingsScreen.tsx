import React, { useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet, Switch } from 'react-native';
import Animated, { FadeInUp } from 'react-native-reanimated';
import { colors, fontSize, borderRadius } from '../theme';

// ── Trust zone data ─────────────────────────────────────────

type Zone = 'green' | 'yellow' | 'red';

interface CategorySetting {
  id: string;
  icon: string;
  name: string;
  description: string;
  zone: Zone;
  trustScore: number;    // 0-1
}

const INITIAL_CATEGORIES: CategorySetting[] = [
  { id: 'morning',      icon: '🌅', name: 'Morning Routine',      description: 'Alarms, wake-up briefings, first-thing prep',          zone: 'green',  trustScore: 0.95 },
  { id: 'work',         icon: '💼', name: 'Work & Productivity',  description: 'Email triage, meeting prep, deadline tracking',        zone: 'yellow', trustScore: 0.72 },
  { id: 'health',       icon: '❤️', name: 'Health & Wellness',    description: 'Sleep patterns, medication, appointments',             zone: 'yellow', trustScore: 0.68 },
  { id: 'finance',      icon: '💰', name: 'Finance & Money',      description: 'Bills, subscriptions, price alerts, negotiation',      zone: 'yellow', trustScore: 0.45 },
  { id: 'social',       icon: '👥', name: 'Social',               description: 'Partner sync, birthdays, follow-ups',                  zone: 'yellow', trustScore: 0.60 },
  { id: 'home',         icon: '🏠', name: 'Home & IoT',           description: 'Lights, thermostat, groceries, deliveries',            zone: 'green',  trustScore: 0.88 },
  { id: 'travel',       icon: '✈️', name: 'Travel',               description: 'Flights, bookings, destination weather',               zone: 'green',  trustScore: 0.82 },
  { id: 'adhd',         icon: '🧠', name: 'ADHD Support',         description: 'Task paralysis detection, micro-steps, focus timer',   zone: 'green',  trustScore: 0.78 },
  { id: 'caregiver',    icon: '🧓', name: 'Caregiver',            description: 'Monitor family member routines + medications',         zone: 'green',  trustScore: 0.85 },
  { id: 'emotional',    icon: '😤', name: 'Wellbeing',            description: 'Stress detection, gentle interventions',               zone: 'green',  trustScore: 0.70 },
  { id: 'healthcare',   icon: '💊', name: 'Healthcare Loop',      description: 'Prescription refills, lab work, pre-visit prep',       zone: 'yellow', trustScore: 0.55 },
  { id: 'documents',    icon: '📄', name: 'Document Vault',       description: 'Insurance cards, IDs, warranties',                     zone: 'green',  trustScore: 0.90 },
];

const ZONE_META: Record<Zone, { label: string; color: string; desc: string }> = {
  green:  { label: 'Auto', color: colors.zoneAuto,   desc: 'ALREADY executes automatically' },
  yellow: { label: 'Review', color: colors.zoneReview, desc: 'Prepared — waits for your approval' },
  red:    { label: 'Never', color: '#FF375F',        desc: 'Never touches this category' },
};

const ZONE_ORDER: Zone[] = ['green', 'yellow', 'red'];

// ── Screen ──────────────────────────────────────────────────

export function SettingsScreen() {
  const [categories, setCategories] = useState(INITIAL_CATEGORIES);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [alwaysListen, setAlwaysListen] = useState(false);

  const cycleZone = (id: string) => {
    setCategories(prev => prev.map(c => {
      if (c.id !== id) return c;
      const next = ZONE_ORDER[(ZONE_ORDER.indexOf(c.zone) + 1) % ZONE_ORDER.length];
      return { ...c, zone: next };
    }));
  };

  const autoCount = categories.filter(c => c.zone === 'green').length;
  const reviewCount = categories.filter(c => c.zone === 'yellow').length;
  const neverCount = categories.filter(c => c.zone === 'red').length;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Settings</Text>
        <Text style={styles.subtitle}>
          {autoCount} auto · {reviewCount} review · {neverCount} never
        </Text>
      </View>

      {/* System toggles */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>System</Text>
        <Toggle
          icon="🔕"
          label="Notifications"
          description="Push alerts for yellow-zone actions"
          value={notificationsEnabled}
          onChange={setNotificationsEnabled}
        />
        <Toggle
          icon="🎤"
          label="Voice"
          description="Respond to voice commands"
          value={voiceEnabled}
          onChange={setVoiceEnabled}
        />
        <Toggle
          icon="〰"
          label="Always listening"
          description='Activate with "Already" wake word'
          value={alwaysListen}
          onChange={setAlwaysListen}
        />
      </View>

      {/* Trust zones */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Trust Zones</Text>
        <Text style={styles.sectionHint}>
          Tap any category to cycle Auto → Review → Never. Trust scores update from your approvals.
        </Text>

        {categories.map((cat, i) => (
          <Animated.View key={cat.id} entering={FadeInUp.delay(i * 30).duration(250)}>
            <Pressable style={styles.categoryRow} onPress={() => cycleZone(cat.id)}>
              <Text style={styles.categoryIcon}>{cat.icon}</Text>
              <View style={styles.categoryText}>
                <Text style={styles.categoryName}>{cat.name}</Text>
                <Text style={styles.categoryDesc}>{cat.description}</Text>
                <View style={styles.trustBar}>
                  <View style={[styles.trustFill, { width: `${cat.trustScore * 100}%`, backgroundColor: ZONE_META[cat.zone].color }]} />
                </View>
              </View>
              <View style={[styles.zoneBadge, { backgroundColor: `${ZONE_META[cat.zone].color}15`, borderColor: `${ZONE_META[cat.zone].color}40` }]}>
                <Text style={[styles.zoneBadgeText, { color: ZONE_META[cat.zone].color }]}>
                  {ZONE_META[cat.zone].label}
                </Text>
              </View>
            </Pressable>
          </Animated.View>
        ))}
      </View>

      {/* About */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>About</Text>
        <View style={styles.aboutRow}>
          <Text style={styles.aboutLabel}>Version</Text>
          <Text style={styles.aboutValue}>1.0.0</Text>
        </View>
        <View style={styles.aboutRow}>
          <Text style={styles.aboutLabel}>API</Text>
          <Text style={styles.aboutValue}>
            {(process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001').replace('https://', '')}
          </Text>
        </View>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ── Components ──────────────────────────────────────────────

function Toggle({ icon, label, description, value, onChange }: {
  icon: string;
  label: string;
  description: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <View style={styles.toggleRow}>
      <Text style={styles.categoryIcon}>{icon}</Text>
      <View style={styles.categoryText}>
        <Text style={styles.categoryName}>{label}</Text>
        <Text style={styles.categoryDesc}>{description}</Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: 'rgba(255,255,255,0.1)', true: colors.indigo }}
        thumbColor={value ? '#fff' : 'rgba(255,255,255,0.6)'}
      />
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    padding: 20,
  },
  header: {
    marginBottom: 24,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 12,
    color: colors.textMuted,
    marginTop: 4,
  },
  section: {
    marginBottom: 28,
  },
  sectionTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 10,
  },
  sectionHint: {
    fontSize: 12,
    color: colors.textTertiary,
    marginBottom: 12,
    lineHeight: 18,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: borderRadius.xl,
    marginBottom: 6,
    gap: 12,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: borderRadius.xl,
    marginBottom: 6,
    gap: 12,
  },
  categoryIcon: {
    fontSize: 20,
  },
  categoryText: {
    flex: 1,
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
  },
  categoryDesc: {
    fontSize: 11,
    color: colors.textTertiary,
    marginTop: 2,
    lineHeight: 15,
  },
  trustBar: {
    height: 3,
    backgroundColor: 'rgba(255,255,255,0.06)',
    borderRadius: 2,
    marginTop: 6,
    overflow: 'hidden',
  },
  trustFill: {
    height: '100%',
    borderRadius: 2,
  },
  zoneBadge: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
  },
  zoneBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  aboutRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: borderRadius.xl,
    marginBottom: 6,
  },
  aboutLabel: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  aboutValue: {
    fontSize: 13,
    color: '#fff',
    fontWeight: '500',
  },
});
