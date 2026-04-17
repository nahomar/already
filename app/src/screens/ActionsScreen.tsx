import React, { useEffect, useState, useCallback } from 'react';
import {
  View, Text, ScrollView, Pressable, StyleSheet, RefreshControl, ActivityIndicator,
} from 'react-native';
import Animated, { FadeInUp, Layout } from 'react-native-reanimated';
import { colors, fontSize, borderRadius } from '../theme';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE || 'http://localhost:3001';

interface Action {
  id: string;
  categoryId: string;
  actionType: string;
  title: string;
  subtitle?: string;
  description?: string;
  icon: string;
  zone: 'green' | 'yellow' | 'red';
  status: 'auto_completed' | 'awaiting_review' | 'approved' | 'dismissed' | 'executed' | 'pending';
  urgencyScore: number;
  confidenceScore: number;
  finalScore: number;
  createdAt: string;
}

type Filter = 'all' | 'pending' | 'done' | 'dismissed';

export function ActionsScreen() {
  const [actions, setActions] = useState<Action[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadActions = useCallback(async () => {
    try {
      setError(null);
      const res = await fetch(`${API_BASE}/api/actions`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { actions: Action[] };
      setActions(data.actions);
    } catch (err: any) {
      setError(err?.message ?? 'Failed to load');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadActions();
  }, [loadActions]);

  const onApprove = useCallback(async (id: string) => {
    try {
      await fetch(`${API_BASE}/api/actions/${id}/approve`, { method: 'POST' });
      setActions(prev => prev.map(a => a.id === id ? { ...a, status: 'approved' } : a));
    } catch { /* silent */ }
  }, []);

  const onDismiss = useCallback(async (id: string) => {
    try {
      await fetch(`${API_BASE}/api/actions/${id}/dismiss`, { method: 'POST' });
      setActions(prev => prev.map(a => a.id === id ? { ...a, status: 'dismissed' } : a));
    } catch { /* silent */ }
  }, []);

  const filtered = actions.filter(a => {
    if (filter === 'all') return true;
    if (filter === 'pending') return a.status === 'awaiting_review' || a.status === 'pending';
    if (filter === 'done') return a.status === 'auto_completed' || a.status === 'approved' || a.status === 'executed';
    if (filter === 'dismissed') return a.status === 'dismissed';
    return true;
  });

  const counts = {
    all: actions.length,
    pending: actions.filter(a => a.status === 'awaiting_review' || a.status === 'pending').length,
    done: actions.filter(a => a.status === 'auto_completed' || a.status === 'approved' || a.status === 'executed').length,
    dismissed: actions.filter(a => a.status === 'dismissed').length,
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.title}>Actions</Text>
        <Text style={styles.subtitle}>
          {counts.done} handled · {counts.pending} awaiting review
        </Text>
      </View>

      {/* Filter pills */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filters} contentContainerStyle={styles.filtersContent}>
        {(['all', 'pending', 'done', 'dismissed'] as Filter[]).map(f => (
          <Pressable
            key={f}
            style={[styles.filterPill, filter === f && styles.filterPillActive]}
            onPress={() => setFilter(f)}
          >
            <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>
              {f.charAt(0).toUpperCase() + f.slice(1)} · {counts[f]}
            </Text>
          </Pressable>
        ))}
      </ScrollView>

      {/* Content */}
      {loading && actions.length === 0 ? (
        <View style={styles.centerState}>
          <ActivityIndicator color={colors.indigo} />
          <Text style={styles.centerText}>Loading actions...</Text>
        </View>
      ) : error ? (
        <View style={styles.centerState}>
          <Text style={styles.errorText}>Couldn't reach server</Text>
          <Text style={styles.centerText}>{error}</Text>
          <Pressable style={styles.retryButton} onPress={() => loadActions()}>
            <Text style={styles.retryText}>Retry</Text>
          </Pressable>
        </View>
      ) : filtered.length === 0 ? (
        <View style={styles.centerState}>
          <Text style={styles.emptyIcon}>✨</Text>
          <Text style={styles.centerText}>No {filter === 'all' ? '' : filter} actions yet.</Text>
          <Text style={styles.hintText}>
            When ALREADY generates actions, they'll appear here.
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => { setRefreshing(true); void loadActions(); }}
              tintColor={colors.indigo}
            />
          }
        >
          {filtered.map((action, i) => (
            <ActionCard
              key={action.id}
              action={action}
              expanded={expandedId === action.id}
              index={i}
              onToggle={() => setExpandedId(expandedId === action.id ? null : action.id)}
              onApprove={() => onApprove(action.id)}
              onDismiss={() => onDismiss(action.id)}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

// ── Card ────────────────────────────────────────────────────

function ActionCard({ action, expanded, index, onToggle, onApprove, onDismiss }: {
  action: Action;
  expanded: boolean;
  index: number;
  onToggle: () => void;
  onApprove: () => void;
  onDismiss: () => void;
}) {
  const zoneColor = action.zone === 'green' ? colors.zoneAuto
    : action.zone === 'yellow' ? colors.zoneReview
    : '#FF375F';

  const statusLabel = statusLabelFor(action.status);
  const statusColor = statusColorFor(action.status);
  const canAct = action.status === 'awaiting_review' || action.status === 'pending';

  return (
    <Animated.View
      entering={FadeInUp.delay(index * 40).duration(280)}
      layout={Layout.duration(200)}
      style={[styles.card, { borderColor: `${zoneColor}30` }]}
    >
      <Pressable onPress={onToggle}>
        <View style={styles.cardHeader}>
          <Text style={styles.cardIcon}>{action.icon}</Text>
          <View style={styles.cardHeaderText}>
            <Text style={styles.cardTitle} numberOfLines={expanded ? undefined : 2}>
              {action.title}
            </Text>
            {action.subtitle && (
              <Text style={styles.cardSubtitle} numberOfLines={expanded ? undefined : 1}>
                {action.subtitle}
              </Text>
            )}
          </View>
          <View style={[styles.statusBadge, { backgroundColor: `${statusColor}15` }]}>
            <Text style={[styles.statusText, { color: statusColor }]}>{statusLabel}</Text>
          </View>
        </View>

        {expanded && (
          <View style={styles.cardBody}>
            {action.description && (
              <Text style={styles.cardDescription}>{action.description}</Text>
            )}
            <View style={styles.scoreRow}>
              <Score label="Urgency" value={action.urgencyScore} color="#FF9F0A" />
              <Score label="Confidence" value={action.confidenceScore} color={colors.indigo} />
              <Score label="Final" value={action.finalScore} color={zoneColor} />
            </View>
            <Text style={styles.timestamp}>
              {new Date(action.createdAt).toLocaleString('en-US', {
                month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
              })}
            </Text>

            {canAct && (
              <View style={styles.actionRow}>
                <Pressable style={[styles.actionBtn, styles.approveBtn]} onPress={onApprove}>
                  <Text style={styles.approveText}>Approve</Text>
                </Pressable>
                <Pressable style={[styles.actionBtn, styles.dismissBtn]} onPress={onDismiss}>
                  <Text style={styles.dismissText}>Dismiss</Text>
                </Pressable>
              </View>
            )}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

function Score({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <View style={styles.score}>
      <Text style={styles.scoreLabel}>{label}</Text>
      <Text style={[styles.scoreValue, { color }]}>{value.toFixed(1)}</Text>
    </View>
  );
}

function statusLabelFor(status: Action['status']): string {
  switch (status) {
    case 'auto_completed': return 'DONE';
    case 'awaiting_review': return 'REVIEW';
    case 'approved': return 'APPROVED';
    case 'dismissed': return 'DISMISSED';
    case 'executed': return 'EXECUTED';
    case 'pending': return 'PENDING';
  }
}

function statusColorFor(status: Action['status']): string {
  switch (status) {
    case 'auto_completed':
    case 'approved':
    case 'executed':
      return colors.zoneAuto;
    case 'awaiting_review':
    case 'pending':
      return colors.zoneReview;
    case 'dismissed':
      return colors.textTertiary;
    default:
      return colors.textSecondary;
  }
}

// ── Styles ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    padding: 20,
    paddingBottom: 12,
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
  filters: {
    maxHeight: 48,
  },
  filtersContent: {
    paddingHorizontal: 20,
    gap: 8,
    paddingVertical: 4,
  },
  filterPill: {
    paddingVertical: 6,
    paddingHorizontal: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    backgroundColor: 'rgba(255,255,255,0.03)',
  },
  filterPillActive: {
    backgroundColor: `${colors.indigo}20`,
    borderColor: colors.indigo,
  },
  filterText: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  filterTextActive: {
    color: '#fff',
    fontWeight: '700',
  },
  list: {
    padding: 16,
    paddingBottom: 80,
    gap: 8,
  },
  card: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    padding: 14,
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  cardIcon: {
    fontSize: 22,
  },
  cardHeaderText: {
    flex: 1,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#fff',
    lineHeight: 19,
  },
  cardSubtitle: {
    fontSize: 11,
    color: colors.textTertiary,
    marginTop: 3,
  },
  statusBadge: {
    paddingVertical: 3,
    paddingHorizontal: 8,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  cardBody: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  cardDescription: {
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 20,
    marginBottom: 12,
  },
  scoreRow: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 10,
  },
  score: {
    flex: 1,
    alignItems: 'flex-start',
  },
  scoreLabel: {
    fontSize: 9,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  scoreValue: {
    fontSize: 18,
    fontWeight: '800',
    marginTop: 2,
  },
  timestamp: {
    fontSize: 11,
    color: colors.textMuted,
    marginBottom: 12,
  },
  actionRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
  },
  approveBtn: {
    backgroundColor: `${colors.zoneAuto}25`,
    borderWidth: 1,
    borderColor: `${colors.zoneAuto}50`,
  },
  approveText: {
    color: colors.zoneAuto,
    fontSize: 13,
    fontWeight: '700',
  },
  dismissBtn: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  dismissText: {
    color: colors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  centerState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
    gap: 8,
  },
  emptyIcon: {
    fontSize: 40,
    marginBottom: 8,
  },
  centerText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
  },
  hintText: {
    color: colors.textMuted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 4,
  },
  errorText: {
    color: '#FF375F',
    fontSize: 14,
    fontWeight: '600',
  },
  retryButton: {
    marginTop: 12,
    paddingVertical: 8,
    paddingHorizontal: 20,
    backgroundColor: `${colors.indigo}20`,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.indigo,
  },
  retryText: {
    color: colors.indigo,
    fontSize: 12,
    fontWeight: '700',
  },
});
