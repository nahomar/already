import React from 'react';
import { View, Text, ScrollView, StyleSheet, Pressable } from 'react-native';
import Animated, { FadeInUp, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming } from 'react-native-reanimated';
import { useEffect } from 'react';
import { colors, borderRadius } from '../theme';

// ── Data ────────────────────────────────────────────────────

interface CareRecipient {
  id: string;
  name: string;
  relationship: string;
  location: string;
  status: 'ok' | 'attention' | 'alert';
  lastActivity: string;
  medicationStreak: number;
  lastVitals?: { bp?: string; hr?: number; oxygen?: number };
  upcomingAppointments: Array<{ type: string; provider: string; date: string }>;
  todayEvents: Array<{ icon: string; label: string; time: string; status: 'done' | 'pending' | 'missed' }>;
}

const DEMO_RECIPIENTS: CareRecipient[] = [
  {
    id: 'mom',
    name: 'Mom',
    relationship: 'Parent',
    location: 'Addis Ababa, Ethiopia',
    status: 'ok',
    lastActivity: '7:15 AM',
    medicationStreak: 14,
    lastVitals: { bp: '128/82', hr: 72, oxygen: 97 },
    upcomingAppointments: [
      { type: 'Cardiologist', provider: 'Dr. Abebe', date: 'Thursday, 10:30 AM' },
    ],
    todayEvents: [
      { icon: '🌅', label: 'Morning activity detected', time: '7:15 AM', status: 'done' },
      { icon: '💊', label: 'Metoprolol taken', time: '7:30 AM', status: 'done' },
      { icon: '🍳', label: 'Breakfast', time: '8:00 AM', status: 'done' },
      { icon: '🚶', label: 'Walk with neighbor', time: '9:15 AM', status: 'done' },
      { icon: '💊', label: 'Atorvastatin', time: '8:00 PM', status: 'pending' },
    ],
  },
];

const STATUS_META = {
  ok:        { label: 'All good', color: '#30D158' },
  attention: { label: 'Needs attention', color: '#FF9F0A' },
  alert:     { label: 'Alert', color: '#FF375F' },
};

// ── Screen ──────────────────────────────────────────────────

export function CaregiverScreen() {
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Caregiver</Text>
        <Text style={styles.subtitle}>Watching over family from anywhere</Text>
      </View>

      {DEMO_RECIPIENTS.map((r, i) => (
        <Animated.View key={r.id} entering={FadeInUp.delay(i * 80).duration(320)}>
          <RecipientCard recipient={r} />
        </Animated.View>
      ))}

      <Pressable style={styles.addCard}>
        <Text style={styles.addIcon}>+</Text>
        <View>
          <Text style={styles.addTitle}>Add someone to watch over</Text>
          <Text style={styles.addSubtitle}>They need ALREADY installed + to approve</Text>
        </View>
      </Pressable>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

function RecipientCard({ recipient }: { recipient: CareRecipient }) {
  const meta = STATUS_META[recipient.status];
  const pulse = useSharedValue(0.5);

  useEffect(() => {
    pulse.value = withRepeat(
      withSequence(withTiming(1, { duration: 1000 }), withTiming(0.5, { duration: 1000 })),
      -1, false
    );
  }, []);

  const pulseStyle = useAnimatedStyle(() => ({ opacity: pulse.value }));

  return (
    <View style={styles.card}>
      {/* Header */}
      <View style={styles.cardHeader}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{recipient.name[0]}</Text>
        </View>
        <View style={styles.cardHeaderText}>
          <Text style={styles.name}>{recipient.name}</Text>
          <Text style={styles.relationship}>
            {recipient.relationship} · {recipient.location}
          </Text>
        </View>
        <View style={styles.statusPill}>
          <Animated.View style={[styles.statusDot, { backgroundColor: meta.color }, pulseStyle]} />
          <Text style={[styles.statusText, { color: meta.color }]}>{meta.label}</Text>
        </View>
      </View>

      {/* Key stats */}
      <View style={styles.statsRow}>
        <Stat value={recipient.lastActivity} label="Last active" />
        <Stat value={`${recipient.medicationStreak} days`} label="Med streak" />
        {recipient.lastVitals?.bp && <Stat value={recipient.lastVitals.bp} label="BP" />}
      </View>

      {/* Today's routine */}
      <View style={styles.section}>
        <Text style={styles.sectionLabel}>Today's routine</Text>
        {recipient.todayEvents.map((e, i) => (
          <View key={i} style={styles.eventRow}>
            <Text style={styles.eventIcon}>{e.icon}</Text>
            <Text style={styles.eventLabel}>{e.label}</Text>
            <Text style={styles.eventTime}>{e.time}</Text>
            <View style={[
              styles.eventStatusDot,
              e.status === 'done' && { backgroundColor: colors.zoneAuto },
              e.status === 'pending' && { backgroundColor: colors.textMuted },
              e.status === 'missed' && { backgroundColor: '#FF375F' },
            ]} />
          </View>
        ))}
      </View>

      {/* Appointments */}
      {recipient.upcomingAppointments.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionLabel}>Upcoming</Text>
          {recipient.upcomingAppointments.map((a, i) => (
            <View key={i} style={styles.appointmentRow}>
              <View style={styles.appointmentLeft}>
                <Text style={styles.appointmentIcon}>🏥</Text>
                <View>
                  <Text style={styles.appointmentType}>{a.type}</Text>
                  <Text style={styles.appointmentProvider}>{a.provider}</Text>
                </View>
              </View>
              <Text style={styles.appointmentDate}>{a.date}</Text>
            </View>
          ))}
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionsRow}>
        <Pressable style={styles.actionButton}>
          <Text style={styles.actionButtonText}>Check in</Text>
        </Pressable>
        <Pressable style={[styles.actionButton, styles.actionButtonSecondary]}>
          <Text style={[styles.actionButtonText, { color: colors.textSecondary }]}>Call</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20 },
  header: { marginBottom: 20 },
  title: { fontSize: 28, fontWeight: '800', color: '#fff', letterSpacing: -0.5 },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 4 },

  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: borderRadius.xxl,
    padding: 16,
    marginBottom: 12,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 16,
  },
  avatar: {
    width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.indigo,
    alignItems: 'center', justifyContent: 'center',
  },
  avatarText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  cardHeaderText: { flex: 1 },
  name: { fontSize: 16, fontWeight: '700', color: '#fff' },
  relationship: { fontSize: 11, color: colors.textTertiary, marginTop: 2 },
  statusPill: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    paddingVertical: 4, paddingHorizontal: 8,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 10,
  },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  statusText: { fontSize: 10, fontWeight: '700', letterSpacing: 0.3 },

  statsRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 16,
  },
  stat: {
    flex: 1,
    padding: 10,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: borderRadius.lg,
  },
  statValue: { color: '#fff', fontSize: 15, fontWeight: '700' },
  statLabel: { color: colors.textMuted, fontSize: 10, marginTop: 2 },

  section: { marginBottom: 14 },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 8,
  },

  eventRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 8,
    gap: 10,
  },
  eventIcon: { fontSize: 16 },
  eventLabel: { flex: 1, color: '#fff', fontSize: 13 },
  eventTime: { color: colors.textTertiary, fontSize: 11 },
  eventStatusDot: { width: 8, height: 8, borderRadius: 4 },

  appointmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  appointmentLeft: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  appointmentIcon: { fontSize: 16 },
  appointmentType: { color: '#fff', fontSize: 13, fontWeight: '600' },
  appointmentProvider: { color: colors.textTertiary, fontSize: 11, marginTop: 2 },
  appointmentDate: { color: colors.textSecondary, fontSize: 11 },

  actionsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  actionButton: {
    flex: 1,
    paddingVertical: 11,
    backgroundColor: colors.indigo,
    borderRadius: 10,
    alignItems: 'center',
  },
  actionButtonSecondary: {
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  actionButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },

  addCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 16,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderStyle: 'dashed',
    borderRadius: borderRadius.xxl,
  },
  addIcon: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: `${colors.indigo}25`,
    color: colors.indigo,
    fontSize: 20,
    fontWeight: '700',
    textAlign: 'center',
    lineHeight: 36,
  },
  addTitle: { color: '#fff', fontSize: 13, fontWeight: '600' },
  addSubtitle: { color: colors.textMuted, fontSize: 11, marginTop: 2 },
});
