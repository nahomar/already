import React, { useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import Animated, { FadeIn, FadeInUp, FadeOut } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { colors, fontSize } from '../theme';

interface Props {
  onComplete: () => void;
}

export function OnboardingScreen({ onComplete }: Props) {
  const [step, setStep] = useState<'welcome' | 'signin' | 'permissions' | 'ready'>('welcome');

  return (
    <View style={styles.container}>
      {step === 'welcome' && (
        <Animated.View entering={FadeIn.duration(600)} exiting={FadeOut.duration(300)} style={styles.center}>
          <Animated.View entering={FadeInUp.delay(200).duration(600)}>
            <LinearGradient
              colors={[colors.gradientStart, colors.gradientEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.logo}
            >
              <Text style={styles.logoText}>A</Text>
            </LinearGradient>
          </Animated.View>

          <Animated.Text entering={FadeInUp.delay(400).duration(600)} style={styles.title}>
            ALREADY
          </Animated.Text>
          <Animated.Text entering={FadeInUp.delay(600).duration(600)} style={styles.tagline}>
            Life, handled.
          </Animated.Text>

          <Animated.View entering={FadeInUp.delay(1000).duration(600)} style={styles.examplesContainer}>
            {[
              '⏰  Sets your alarm from tomorrow\'s email',
              '🚗  Optimizes your route before you leave',
              '✉️  Drafts replies in your voice',
              '💰  Negotiates your bills while you sleep',
            ].map((ex, i) => (
              <Animated.Text key={i} entering={FadeInUp.delay(1000 + i * 150).duration(400)} style={styles.example}>
                {ex}
              </Animated.Text>
            ))}
          </Animated.View>

          <Animated.View entering={FadeInUp.delay(1800).duration(600)}>
            <TouchableOpacity onPress={() => setStep('signin')} activeOpacity={0.8}>
              <LinearGradient
                colors={[colors.gradientStart, colors.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.button}
              >
                <Text style={styles.buttonText}>Get Started</Text>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      )}

      {step === 'signin' && (
        <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(300)} style={styles.center}>
          <Text style={styles.stepTitle}>Sign in once.</Text>
          <Text style={styles.stepSubtitle}>That's the only thing you'll ever have to do.</Text>

          <View style={styles.authButtons}>
            <TouchableOpacity
              style={[styles.authButton, { backgroundColor: '#fff' }]}
              onPress={() => setStep('permissions')}
              activeOpacity={0.8}
            >
              <Text style={styles.googleIcon}>G</Text>
              <Text style={[styles.authButtonText, { color: '#000' }]}>Continue with Google</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.authButton, { backgroundColor: '#000', borderWidth: 1, borderColor: 'rgba(255,255,255,0.2)' }]}
              onPress={() => setStep('permissions')}
              activeOpacity={0.8}
            >
              <Text style={styles.appleIcon}></Text>
              <Text style={[styles.authButtonText, { color: '#fff' }]}>Continue with Apple</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.privacyNote}>
            Connects email + calendar + contacts.{'\n'}
            Your data never leaves your device unencrypted.
          </Text>
        </Animated.View>
      )}

      {step === 'permissions' && (
        <Animated.View entering={FadeIn.duration(400)} exiting={FadeOut.duration(300)} style={styles.center}>
          <Text style={styles.stepTitle}>One more thing.</Text>
          <Text style={styles.stepSubtitle}>
            ALREADY needs to see your notifications{'\n'}so it can handle them for you.
          </Text>

          <TouchableOpacity
            onPress={() => setStep('ready')}
            activeOpacity={0.8}
          >
            <LinearGradient
              colors={[colors.gradientStart, colors.gradientEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>Allow Notifications</Text>
            </LinearGradient>
          </TouchableOpacity>

          <Text style={styles.privacyNote}>
            Required for proactive actions.{'\n'}
            You can change this anytime in Settings.
          </Text>
        </Animated.View>
      )}

      {step === 'ready' && (
        <Animated.View entering={FadeIn.duration(400)} style={styles.center}>
          <Animated.View entering={FadeInUp.delay(200).duration(600)}>
            <LinearGradient
              colors={[colors.gradientStart, colors.gradientEnd]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.readyOrb}
            >
              <Text style={styles.readyCheck}>✓</Text>
            </LinearGradient>
          </Animated.View>

          <Animated.Text entering={FadeInUp.delay(400).duration(600)} style={styles.readyTitle}>
            That's it. You're done.
          </Animated.Text>
          <Animated.Text entering={FadeInUp.delay(600).duration(600)} style={styles.readySubtitle}>
            Say "Already" anytime.{'\n'}
            I'll handle the rest.
          </Animated.Text>

          <Animated.View entering={FadeInUp.delay(1000).duration(600)}>
            <TouchableOpacity onPress={onComplete} activeOpacity={0.8}>
              <LinearGradient
                colors={[colors.gradientStart, colors.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={styles.button}
              >
                <Text style={styles.buttonText}>Start Living</Text>
              </LinearGradient>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      )}

      {/* Step indicators */}
      <View style={styles.dots}>
        {['welcome', 'signin', 'permissions', 'ready'].map((s, i) => (
          <View
            key={s}
            style={[
              styles.dot,
              {
                backgroundColor: s === step ? colors.indigo : 'rgba(255,255,255,0.15)',
                width: s === step ? 20 : 6,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 32,
  },
  logo: {
    width: 72,
    height: 72,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  logoText: {
    fontSize: 32,
    fontWeight: '900',
    color: '#fff',
  },
  title: {
    fontSize: 32,
    fontWeight: '800',
    color: '#fff',
    letterSpacing: -1,
    fontFamily: 'serif',
  },
  tagline: {
    fontSize: 16,
    color: colors.purple,
    fontStyle: 'italic',
    fontFamily: 'serif',
    marginTop: 4,
    marginBottom: 32,
  },
  examplesContainer: {
    alignSelf: 'stretch',
    marginBottom: 40,
  },
  example: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.5)',
    lineHeight: 28,
    paddingLeft: 8,
  },
  button: {
    paddingVertical: 16,
    paddingHorizontal: 40,
    borderRadius: 14,
    minWidth: 240,
    alignItems: 'center',
  },
  buttonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '700',
  },
  stepTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  stepSubtitle: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.45)',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 40,
  },
  authButtons: {
    width: '100%',
    gap: 12,
    marginBottom: 24,
  },
  authButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    borderRadius: 14,
    gap: 10,
  },
  googleIcon: {
    fontSize: 20,
    fontWeight: '700',
    color: '#4285F4',
  },
  appleIcon: {
    fontSize: 20,
    color: '#fff',
  },
  authButtonText: {
    fontSize: 16,
    fontWeight: '600',
  },
  privacyNote: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.25)',
    textAlign: 'center',
    lineHeight: 18,
    marginTop: 16,
  },
  readyOrb: {
    width: 80,
    height: 80,
    borderRadius: 40,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 24,
  },
  readyCheck: {
    fontSize: 36,
    color: '#fff',
    fontWeight: '700',
  },
  readyTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: '#fff',
    textAlign: 'center',
    marginBottom: 8,
  },
  readySubtitle: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.45)',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: 40,
  },
  dots: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 40,
  },
  dot: {
    height: 6,
    borderRadius: 3,
  },
});
