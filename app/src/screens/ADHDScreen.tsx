import React, { useEffect, useState } from 'react';
import { View, Text, ScrollView, Pressable, StyleSheet } from 'react-native';
import Animated, {
  FadeInUp, useSharedValue, useAnimatedStyle, withRepeat, withSequence, withTiming, withSpring,
} from 'react-native-reanimated';
import { colors, borderRadius } from '../theme';

// ── Data ────────────────────────────────────────────────────

interface Task {
  id: string;
  title: string;
  detectedPattern: string;
  opens: number;
  edits: number;
  duration: string;
  microSteps: string[];
  currentStepIndex: number;
  timerMinutes: number;
  status: 'paralyzed' | 'in_progress' | 'completed';
}

const DEMO_TASKS: Task[] = [
  {
    id: 'cis',
    title: 'CIS NAV Config',
    detectedPattern: 'Opened 4 times, 0 edits in 1h 29m',
    opens: 4,
    edits: 0,
    duration: '1h 29m',
    microSteps: [
      'Open the NAV config file in VS Code',
      'Read the first function signature out loud',
      'Change one variable name you don\'t like',
      'Commit with any message',
    ],
    currentStepIndex: 0,
    timerMinutes: 8,
    status: 'paralyzed',
  },
];

// ── Screen ──────────────────────────────────────────────────

export function ADHDScreen() {
  const [tasks, setTasks] = useState(DEMO_TASKS);
  const [focusMode, setFocusMode] = useState(false);

  const advance = (taskId: string) => {
    setTasks(prev => prev.map(t => {
      if (t.id !== taskId) return t;
      const next = t.currentStepIndex + 1;
      if (next >= t.microSteps.length) {
        return { ...t, currentStepIndex: next, status: 'completed' };
      }
      return { ...t, currentStepIndex: next, status: 'in_progress' };
    }));
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <Text style={styles.icon}>🧠</Text>
          <View>
            <Text style={styles.title}>Executive Function</Text>
            <Text style={styles.subtitle}>I notice what's hard. Let me help.</Text>
          </View>
        </View>
      </View>

      {/* Focus mode card */}
      <Animated.View entering={FadeInUp.duration(300)}>
        <FocusModeCard enabled={focusMode} onToggle={() => setFocusMode(!focusMode)} />
      </Animated.View>

      {/* Paralysis detection */}
      <Text style={styles.sectionTitle}>Task paralysis detected</Text>
      {tasks.filter(t => t.status !== 'completed').map((task, i) => (
        <Animated.View key={task.id} entering={FadeInUp.delay((i + 1) * 80).duration(320)}>
          <TaskCard task={task} onAdvance={() => advance(task.id)} />
        </Animated.View>
      ))}

      {/* Completed */}
      {tasks.some(t => t.status === 'completed') && (
        <>
          <Text style={styles.sectionTitle}>Cleared today</Text>
          {tasks.filter(t => t.status === 'completed').map(task => (
            <View key={task.id} style={styles.completedCard}>
              <Text style={styles.completedIcon}>✓</Text>
              <Text style={styles.completedTitle}>{task.title}</Text>
            </View>
          ))}
        </>
      )}

      {/* Gentle reminder */}
      <View style={styles.reminderCard}>
        <Text style={styles.reminderIcon}>🫂</Text>
        <Text style={styles.reminderText}>
          Your brain isn't broken. It just needs different scaffolding.{'\n'}
          Start with step one. That's all that matters right now.
        </Text>
      </View>

      <View style={{ height: 40 }} />
    </ScrollView>
  );
}

// ── Focus mode ──────────────────────────────────────────────

function FocusModeCard({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  const glow = useSharedValue(0);

  useEffect(() => {
    glow.value = enabled
      ? withRepeat(
          withSequence(
            withTiming(0.4, { duration: 1800 }),
            withTiming(0.1, { duration: 1800 })
          ),
          -1, false
        )
      : withTiming(0, { duration: 300 });
  }, [enabled]);

  const glowStyle = useAnimatedStyle(() => ({ opacity: glow.value }));

  return (
    <Pressable onPress={onToggle}>
      <View style={[styles.focusCard, enabled && styles.focusCardActive]}>
        <Animated.View style={[styles.focusGlow, glowStyle]} />
        <View style={styles.focusCardContent}>
          <View>
            <Text style={styles.focusTitle}>
              {enabled ? 'Focus mode on' : 'Focus mode'}
            </Text>
            <Text style={styles.focusSubtitle}>
              {enabled
                ? 'DND active · lo-fi playing · 25min timer'
                : 'Tap to activate — notifications held, playlist starts'}
            </Text>
          </View>
          <View style={[styles.focusToggle, enabled && styles.focusToggleActive]}>
            <View style={[styles.focusToggleDot, enabled && styles.focusToggleDotActive]} />
          </View>
        </View>
      </View>
    </Pressable>
  );
}

// ── Task ────────────────────────────────────────────────────

function TaskCard({ task, onAdvance }: { task: Task; onAdvance: () => void }) {
  const progress = task.currentStepIndex / task.microSteps.length;
  const progressWidth = useSharedValue(0);

  useEffect(() => {
    progressWidth.value = withSpring(progress, { damping: 15, stiffness: 80 });
  }, [progress]);

  const progressStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value * 100}%`,
  }));

  const currentStep = task.microSteps[task.currentStepIndex];

  return (
    <View style={styles.taskCard}>
      <View style={styles.taskHeader}>
        <Text style={styles.taskTitle}>{task.title}</Text>
        <Text style={styles.taskPattern}>{task.detectedPattern}</Text>
      </View>

      {/* Progress */}
      <View style={styles.progressBar}>
        <Animated.View style={[styles.progressFill, progressStyle]} />
      </View>
      <Text style={styles.progressLabel}>
        Step {Math.min(task.currentStepIndex + 1, task.microSteps.length)} of {task.microSteps.length}
      </Text>

      {/* Current micro-step */}
      {currentStep && (
        <View style={styles.microStepCard}>
          <Text style={styles.microStepIcon}>🪜</Text>
          <Text style={styles.microStepText}>{currentStep}</Text>
        </View>
      )}

      {/* Timer + actions */}
      <View style={styles.taskFooter}>
        <View style={styles.timerBadge}>
          <Text style={styles.timerIcon}>⏱</Text>
          <Text style={styles.timerText}>{task.timerMinutes} min</Text>
        </View>
        <Pressable style={styles.doneButton} onPress={onAdvance}>
          <Text style={styles.doneButtonText}>
            {task.currentStepIndex === task.microSteps.length - 1 ? 'Done — nice work' : 'Did it'}
          </Text>
        </Pressable>
      </View>

      {/* All steps preview */}
      <View style={styles.allStepsSection}>
        <Text style={styles.allStepsLabel}>All steps</Text>
        {task.microSteps.map((step, i) => (
          <View key={i} style={styles.stepRow}>
            <View style={[
              styles.stepDot,
              i < task.currentStepIndex && { backgroundColor: colors.zoneAuto, borderColor: colors.zoneAuto },
              i === task.currentStepIndex && { borderColor: colors.indigo, borderWidth: 2 },
            ]} />
            <Text style={[
              styles.stepText,
              i < task.currentStepIndex && { color: colors.textMuted, textDecorationLine: 'line-through' },
              i === task.currentStepIndex && { color: '#fff', fontWeight: '600' },
            ]}>
              {step}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

// ── Styles ──────────────────────────────────────────────────

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20 },

  header: { marginBottom: 20 },
  headerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  icon: { fontSize: 32 },
  title: { fontSize: 26, fontWeight: '800', color: '#fff', letterSpacing: -0.5 },
  subtitle: { fontSize: 12, color: colors.textMuted, marginTop: 2 },

  sectionTitle: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 20,
    marginBottom: 8,
  },

  focusCard: {
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    borderRadius: borderRadius.xxl,
    padding: 18,
    overflow: 'hidden',
  },
  focusCardActive: {
    borderColor: `${colors.indigo}50`,
    backgroundColor: `${colors.indigo}08`,
  },
  focusGlow: {
    position: 'absolute',
    top: -50, left: -50, right: -50, bottom: -50,
    backgroundColor: colors.indigo,
  },
  focusCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  focusTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  focusSubtitle: { color: colors.textTertiary, fontSize: 11, marginTop: 4 },
  focusToggle: {
    width: 44, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.1)',
    padding: 2,
  },
  focusToggleActive: { backgroundColor: colors.indigo },
  focusToggleDot: {
    width: 22, height: 22, borderRadius: 11,
    backgroundColor: '#fff',
  },
  focusToggleDotActive: { transform: [{ translateX: 18 }] },

  taskCard: {
    backgroundColor: 'rgba(236,72,153,0.05)',
    borderWidth: 1,
    borderColor: `${colors.pink}30`,
    borderRadius: borderRadius.xxl,
    padding: 16,
    marginBottom: 12,
  },
  taskHeader: { marginBottom: 12 },
  taskTitle: { color: '#fff', fontSize: 16, fontWeight: '700' },
  taskPattern: { color: colors.pink, fontSize: 11, marginTop: 4 },

  progressBar: {
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 4,
  },
  progressFill: { height: '100%', backgroundColor: colors.pink, borderRadius: 2 },
  progressLabel: { color: colors.textMuted, fontSize: 10, marginBottom: 12 },

  microStepCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: 'rgba(99,102,241,0.1)',
    borderWidth: 1,
    borderColor: `${colors.indigo}40`,
    borderRadius: borderRadius.xl,
    marginBottom: 12,
  },
  microStepIcon: { fontSize: 20 },
  microStepText: { flex: 1, color: '#fff', fontSize: 14, lineHeight: 20, fontWeight: '500' },

  taskFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 16,
  },
  timerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    backgroundColor: 'rgba(255,255,255,0.04)',
    borderRadius: 10,
  },
  timerIcon: { fontSize: 12 },
  timerText: { color: colors.textSecondary, fontSize: 12, fontWeight: '600' },

  doneButton: {
    flex: 1,
    paddingVertical: 11,
    backgroundColor: colors.indigo,
    borderRadius: 10,
    alignItems: 'center',
  },
  doneButtonText: { color: '#fff', fontSize: 13, fontWeight: '700' },

  allStepsSection: {
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.05)',
  },
  allStepsLabel: {
    color: colors.textMuted,
    fontSize: 10,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 8,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  stepDot: {
    width: 10, height: 10, borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  stepText: { flex: 1, color: colors.textSecondary, fontSize: 12 },

  completedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(48,209,88,0.05)',
    borderWidth: 1,
    borderColor: 'rgba(48,209,88,0.2)',
    borderRadius: borderRadius.xl,
    marginBottom: 6,
  },
  completedIcon: {
    color: colors.zoneAuto,
    fontSize: 16,
    fontWeight: '700',
  },
  completedTitle: { color: colors.textSecondary, fontSize: 13, textDecorationLine: 'line-through' },

  reminderCard: {
    marginTop: 20,
    padding: 16,
    flexDirection: 'row',
    gap: 12,
    backgroundColor: 'rgba(255,255,255,0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.05)',
    borderRadius: borderRadius.xxl,
  },
  reminderIcon: { fontSize: 20 },
  reminderText: { flex: 1, color: colors.textSecondary, fontSize: 12, lineHeight: 19 },
});
