/**
 * Emergency Pre-Cached Responses — zero-latency JARVIS moments.
 *
 * When a fall is detected or the user says "help" through AirPods, we can't
 * wait for Claude to reason. These responses fire instantly from memory and
 * kick off concurrent server-side actions.
 */

import * as Speech from 'expo-speech';

export type EmergencyKind =
  | 'fall_detected'
  | 'distress_keyword'
  | 'medical_emergency'
  | 'car_accident'
  | 'no_response';

interface CannedResponse {
  immediate: string;
  followUp: string;
  actions: string[];    // action types to queue concurrently
}

const RESPONSES: Record<EmergencyKind, CannedResponse> = {
  fall_detected: {
    immediate: "I detected a fall. Are you okay? I'll call your emergency contact in 30 seconds unless you respond.",
    followUp: "Contacting your emergency contact now with your last known location.",
    actions: ['ping_emergency_contact', 'share_location', 'activate_fall_followup_timer'],
  },

  distress_keyword: {
    immediate: "I heard you. Calling for help now.",
    followUp: "Emergency services notified. Stay on the line with me.",
    actions: ['dial_911', 'ping_emergency_contact', 'share_location'],
  },

  medical_emergency: {
    immediate: "Medical emergency mode activated. Dialing 911. Share your location.",
    followUp: "Help is on the way. Your medical info card is ready for paramedics.",
    actions: ['dial_911', 'show_medical_info_card', 'ping_emergency_contact'],
  },

  car_accident: {
    immediate: "Crash detected. Are you okay? Calling emergency services if you don't respond.",
    followUp: "Calling 911 now with your location and vehicle info.",
    actions: ['activate_crash_followup', 'dial_911', 'ping_emergency_contact', 'share_location'],
  },

  no_response: {
    immediate: "I haven't heard from you in a while. Checking in.",
    followUp: "No response. Notifying your emergency contact with your last known location.",
    actions: ['ping_emergency_contact', 'share_location'],
  },
};

export interface EmergencyDispatcher {
  speakImmediate(kind: EmergencyKind): Promise<void>;
  speakFollowUp(kind: EmergencyKind): Promise<void>;
  getActions(kind: EmergencyKind): string[];
}

export const emergencyDispatcher: EmergencyDispatcher = {
  async speakImmediate(kind) {
    const response = RESPONSES[kind];
    if (!response) return;
    Speech.speak(response.immediate, {
      language: 'en-US',
      pitch: 1.0,
      rate: 1.05,
    });
  },

  async speakFollowUp(kind) {
    const response = RESPONSES[kind];
    if (!response) return;
    Speech.speak(response.followUp, { language: 'en-US' });
  },

  getActions(kind) {
    return RESPONSES[kind]?.actions ?? [];
  },
};

export { RESPONSES as EMERGENCY_RESPONSES };
