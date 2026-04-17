import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, TouchableOpacity, Pressable, StyleSheet, ScrollView, Platform } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withSequence,
  withTiming,
  FadeIn,
  FadeInUp,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize } from '../theme';

interface ConversationLine {
  speaker: 'already' | 'user';
  text: string;
  timestamp: string;
}

interface ApprovalCard {
  id: string;
  icon: string;
  title: string;
  subtitle: string;
  status: 'pending' | 'approved' | 'dismissed';
}

// Simulated Jarvis conversation
const DEMO_CONVERSATION: ConversationLine[] = [
  { speaker: 'already', text: "Good morning, Nahom. It's 5:46 AM. Fifty-two degrees, rain starting at 6:30. I've set your umbrella reminder.", timestamp: '5:46 AM' },
  { speaker: 'already', text: 'Your 7 AM board meeting with Sarah — three things that matter from the deck: APAC revenue is up 23%, the Q3 pipeline has a gap in enterprise, and the new pricing model needs a decision by Friday.', timestamp: '5:46 AM' },
  { speaker: 'already', text: "Route optimized — El Camino saves 12 minutes over I-101 due to rain delays. You'll be there by 6:48.", timestamp: '5:46 AM' },
  { speaker: 'already', text: "Takashi from Tokyo emailed at 2:47 AM — needs Q3 APAC numbers for his board deck by 9 AM JST. I drafted a reply with the spreadsheet attached. Want me to read it?", timestamp: '5:47 AM' },
  { speaker: 'user', text: 'Yeah, read it.', timestamp: '5:47 AM' },
  { speaker: 'already', text: "\"Hi Takashi, here are the Q3 APAC numbers — spreadsheet attached. The highlights: revenue up 23% YoY, 4 new enterprise accounts, and the APAC pipeline is at 2.1x coverage. Let me know if you need anything else before your board meeting. Thanks, Nahom.\"", timestamp: '5:47 AM' },
  { speaker: 'user', text: "Change 'Thanks' to 'Best' and add 'Happy to jump on a call if needed.'", timestamp: '5:47 AM' },
  { speaker: 'already', text: "Updated. Want me to send it?", timestamp: '5:47 AM' },
  { speaker: 'user', text: 'Send it.', timestamp: '5:47 AM' },
  { speaker: 'already', text: "Sent. Takashi will have it before his 9 AM.", timestamp: '5:47 AM' },
  { speaker: 'already', text: "Your Comcast bill — I called them last night. Navigated the IVR, talked to retention, referenced AT&T's lower rate. Bill reduced from $107 to $82 a month. That's $300 saved this year.", timestamp: '5:48 AM' },
  { speaker: 'user', text: 'Nice.', timestamp: '5:48 AM' },
  { speaker: 'already', text: "Emma's running 25 minutes late. I pushed your Nobu reservation to 8:30 and texted her. She knows.", timestamp: '5:48 AM' },
  { speaker: 'already', text: "Mom in Addis Ababa — morning routine normal. Meds taken at 7:30, 14-day streak. Blood pressure 128/82. Her cardiologist appointment Thursday — reminder sent.", timestamp: '5:48 AM' },
  { speaker: 'already', text: "That's everything. You handled your day in 90 seconds. Go crush that meeting.", timestamp: '5:49 AM' },
  { speaker: 'user', text: 'Thanks, Already.', timestamp: '5:49 AM' },
  { speaker: 'already', text: 'Anytime.', timestamp: '5:49 AM' },
];

const DEMO_APPROVALS: ApprovalCard[] = [
  { id: '1', icon: '✉️', title: "Reply to Takashi — Q3 APAC numbers", subtitle: 'Sent ✓', status: 'approved' },
  { id: '2', icon: '🍽️', title: 'Nobu reservation → 8:30 PM', subtitle: 'Auto-handled', status: 'approved' },
  { id: '3', icon: '🇪🇸', title: 'Spanish lesson — 25 min gap at 10:35 AM', subtitle: 'Say "Already, approve" — or tap', status: 'pending' },
];

export function JarvisScreen() {
  const [conversationIdx, setConversationIdx] = useState(0);
  const [started, setStarted] = useState(false);
  const [approvals, setApprovals] = useState(DEMO_APPROVALS);

  // Breathing orb animation
  const orbScale = useSharedValue(1);
  const orbOpacity = useSharedValue(0.6);

  useEffect(() => {
    orbScale.value = withRepeat(
      withSequence(
        withTiming(1.15, { duration: 2000 }),
        withTiming(1, { duration: 2000 })
      ),
      -1, false
    );
    orbOpacity.value = withRepeat(
      withSequence(
        withTiming(0.9, { duration: 2000 }),
        withTiming(0.6, { duration: 2000 })
      ),
      -1, false
    );
  }, []);

  const orbStyle = useAnimatedStyle(() => ({
    transform: [{ scale: orbScale.value }],
    opacity: orbOpacity.value,
  }));

  // Waveform animation for speaking
  const waveAmplitude = useSharedValue(0);
  useEffect(() => {
    if (started) {
      waveAmplitude.value = withRepeat(
        withSequence(
          withTiming(1, { duration: 300 }),
          withTiming(0.3, { duration: 200 }),
          withTiming(0.8, { duration: 250 }),
          withTiming(0.2, { duration: 300 })
        ),
        -1, false
      );
    }
  }, [started]);

  // Stream conversation
  useEffect(() => {
    if (!started) return;
    if (conversationIdx >= DEMO_CONVERSATION.length) return;

    const line = DEMO_CONVERSATION[conversationIdx];
    const delay = line.speaker === 'user' ? 1500 : Math.max(2000, line.text.length * 25);

    const timer = setTimeout(() => {
      setConversationIdx(i => i + 1);
    }, delay);

    return () => clearTimeout(timer);
  }, [started, conversationIdx]);

  const startConversation = () => {
    setStarted(true);
    setConversationIdx(1); // Skip to first line appearing
  };

  const approveItem = (id: string) => {
    setApprovals(prev =>
      prev.map(a => a.id === id ? { ...a, status: 'approved', subtitle: 'Approved ✓' } : a)
    );
  };

  const visibleLines = DEMO_CONVERSATION.slice(0, conversationIdx);
  const currentSpeaker = conversationIdx < DEMO_CONVERSATION.length
    ? DEMO_CONVERSATION[conversationIdx]?.speaker
    : null;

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
          <Text style={styles.listeningHint}> · always listening</Text>
        </View>
      </View>

      {/* Main content */}
      {!started ? (
        // Idle state — breathing orb (tap anywhere or say "Already")
        <Pressable style={styles.idleContainer} onPress={startConversation}>
          <Animated.View style={[styles.orbOuter, orbStyle]}>
            <LinearGradient
              colors={[colors.gradientStart, colors.gradientEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.orb}
            />
          </Animated.View>
          <Text style={styles.idleHint}>Say "Already"</Text>
          <Text style={styles.clock}>{new Date().toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}</Text>
        </Pressable>
      ) : (
        // Active conversation
        <View style={styles.activeContainer}>
          {/* Waveform indicator */}
          <View style={styles.waveformContainer}>
            {currentSpeaker && (
              <View style={styles.waveformRow}>
                {[...Array(12)].map((_, i) => (
                  <WaveBar
                    key={i}
                    index={i}
                    color={currentSpeaker === 'already' ? colors.purple : colors.zoneAuto}
                    active={conversationIdx < DEMO_CONVERSATION.length}
                  />
                ))}
              </View>
            )}
            {currentSpeaker && (
              <Text style={[styles.speakerLabel, { color: currentSpeaker === 'already' ? colors.purple : colors.zoneAuto }]}>
                {currentSpeaker === 'already' ? 'ALREADY' : 'YOU'}
              </Text>
            )}
          </View>

          {/* Transcript */}
          <ScrollView
            style={styles.transcript}
            contentContainerStyle={styles.transcriptContent}
            showsVerticalScrollIndicator={false}
          >
            {visibleLines.map((line, i) => (
              <Animated.View
                key={i}
                entering={FadeInUp.duration(300)}
                style={[
                  styles.line,
                  line.speaker === 'user' ? styles.userLine : styles.alreadyLine,
                ]}
              >
                <Text style={[
                  styles.lineText,
                  {
                    color: line.speaker === 'user' ? colors.zoneAuto : 'rgba(255,255,255,0.55)',
                    fontWeight: line.speaker === 'user' ? '600' : '400',
                  },
                ]}>
                  {line.speaker === 'user' ? '→ ' : ''}{line.text}
                </Text>
              </Animated.View>
            ))}
          </ScrollView>

          {/* Approval cards */}
          {conversationIdx >= DEMO_CONVERSATION.length - 2 && (
            <Animated.View entering={FadeInUp.delay(500).duration(400)} style={styles.approvalSection}>
              {approvals.map((card) => (
                <TouchableOpacity
                  key={card.id}
                  style={[
                    styles.approvalCard,
                    card.status === 'approved' && styles.approvalCardDone,
                  ]}
                  onPress={() => card.status === 'pending' && approveItem(card.id)}
                  activeOpacity={card.status === 'pending' ? 0.7 : 1}
                >
                  <Text style={styles.approvalIcon}>{card.icon}</Text>
                  <View style={styles.approvalText}>
                    <Text style={[styles.approvalTitle, card.status === 'approved' && { color: 'rgba(255,255,255,0.3)' }]}>
                      {card.title}
                    </Text>
                    <Text style={[
                      styles.approvalSubtitle,
                      { color: card.status === 'approved' ? colors.zoneAuto : colors.zoneReview },
                    ]}>
                      {card.subtitle}
                    </Text>
                  </View>
                </TouchableOpacity>
              ))}
            </Animated.View>
          )}
        </View>
      )}

      {/* Bottom metric */}
      {started && conversationIdx >= DEMO_CONVERSATION.length - 3 && (
        <Animated.View entering={FadeIn.delay(800).duration(600)} style={styles.metricBar}>
          <View style={styles.metric}>
            <Text style={styles.metricValue}>47 min</Text>
            <Text style={styles.metricLabel}>you on phone</Text>
          </View>
          <View style={styles.metricDivider} />
          <View style={styles.metric}>
            <Text style={[styles.metricValue, { color: colors.purple }]}>4h 12m</Text>
            <Text style={styles.metricLabel}>handled by ALREADY</Text>
          </View>
        </Animated.View>
      )}
    </View>
  );
}

function WaveBar({ index, color, active }: { index: number; color: string; active: boolean }) {
  const height = useSharedValue(4);

  useEffect(() => {
    if (active) {
      height.value = withRepeat(
        withSequence(
          withTiming(8 + Math.random() * 20, { duration: 150 + Math.random() * 200 }),
          withTiming(4 + Math.random() * 8, { duration: 150 + Math.random() * 200 })
        ),
        -1, false
      );
    } else {
      height.value = withTiming(4, { duration: 300 });
    }
  }, [active]);

  const style = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <Animated.View style={[styles.waveBar, { backgroundColor: color }, style]} />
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
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerLogo: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerLogoText: {
    fontSize: 9,
    fontWeight: '800',
    color: '#fff',
  },
  headerTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#fff',
    marginLeft: 6,
  },
  listeningHint: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.15)',
    fontWeight: '500',
  },

  // Idle state
  idleContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orbOuter: {
    width: 100,
    height: 100,
    borderRadius: 50,
    shadowColor: colors.indigo,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 30,
    elevation: 15,
  },
  orb: {
    width: 100,
    height: 100,
    borderRadius: 50,
  },
  idleHint: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.2)',
    marginTop: 24,
  },
  clock: {
    fontSize: 11,
    color: 'rgba(255,255,255,0.1)',
    marginTop: 8,
  },

  // Active state
  activeContainer: {
    flex: 1,
  },
  waveformContainer: {
    alignItems: 'center',
    paddingVertical: 16,
  },
  waveformRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 30,
  },
  waveBar: {
    width: 3,
    borderRadius: 2,
  },
  speakerLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1,
    marginTop: 6,
  },

  // Transcript
  transcript: {
    flex: 1,
    paddingHorizontal: 20,
  },
  transcriptContent: {
    paddingBottom: 16,
  },
  line: {
    marginBottom: 12,
  },
  alreadyLine: {},
  userLine: {
    paddingLeft: 12,
  },
  lineText: {
    fontSize: 14,
    lineHeight: 21,
  },

  // Approvals
  approvalSection: {
    paddingHorizontal: 16,
    paddingBottom: 8,
    gap: 6,
  },
  approvalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(255,255,255,0.03)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.06)',
    gap: 10,
  },
  approvalCardDone: {
    opacity: 0.5,
  },
  approvalIcon: {
    fontSize: 18,
  },
  approvalText: {
    flex: 1,
  },
  approvalTitle: {
    fontSize: 13,
    color: '#fff',
    fontWeight: '500',
  },
  approvalSubtitle: {
    fontSize: 11,
    marginTop: 2,
  },

  // Bottom metric
  metricBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 24,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.04)',
    gap: 24,
  },
  metric: {
    alignItems: 'center',
  },
  metricValue: {
    fontSize: 20,
    fontWeight: '800',
    color: 'rgba(255,255,255,0.3)',
  },
  metricLabel: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.2)',
    marginTop: 2,
  },
  metricDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
});
