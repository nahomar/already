import { v4 as uuidv4 } from 'uuid';
import { processSignal, SignalInput } from '../ai/pipeline';

const MOCK_SIGNALS: Omit<SignalInput, 'id' | 'userId'>[] = [
  {
    sourceType: 'email',
    signalType: 'email.received',
    categoryId: 'work',
    payload: {
      from: 'Sarah Chen <sarah.chen@company.com>',
      subject: 'Q2 Board Deck - 7 AM Meeting Tomorrow',
      body: 'Hi, attached is the 42-page Q2 board deck for our 7 AM meeting tomorrow. Please review the APAC section on page 23. See you there.',
      attachments: [{ name: 'Q2_Board_Deck.pdf', pages: 42 }],
      receivedAt: new Date().toISOString(),
    },
  },
  {
    sourceType: 'health',
    signalType: 'health.anomaly',
    categoryId: 'health',
    payload: {
      anomalyType: 'sleep_pattern_degradation',
      metrics: {
        sleepAvgThisWeek: 5.4,
        sleepAvgBaseline: 7.1,
        screenTimeShift: '+2h later than baseline',
        typingSpeedDelta: '-15%',
        historicalMatch: { date: 'October 2025', similarity: 0.87, outcome: 'flu' },
      },
    },
  },
  {
    sourceType: 'finance',
    signalType: 'finance.price_change',
    categoryId: 'finance',
    payload: {
      provider: 'Comcast',
      previousAmount: 89,
      newAmount: 107,
      changeReason: '12-month promotional rate expired March 28',
      competitorOffers: [
        { provider: 'AT&T', plan: 'Internet 300', price: 79 },
      ],
    },
  },
  {
    sourceType: 'behavioral',
    signalType: 'adhd.task_paralysis',
    categoryId: 'adhd',
    payload: {
      fileName: 'CIS_module_config.ts',
      openCount: 4,
      openTimes: ['9:12', '9:38', '10:05', '10:41'],
      editsPerOpen: [0, 0, 0, 0],
      totalDuration: '1h 29m',
      pattern: 'task_initiation_failure',
    },
  },
  {
    sourceType: 'caregiver',
    signalType: 'caregiver.routine_check',
    categoryId: 'caregiver',
    payload: {
      careRecipient: 'Mom',
      location: 'Addis Ababa',
      morningActivity: { detected: true, time: '7:15 AM' },
      medication: { taken: true, time: '7:30 AM', streak: 14 },
      vitals: { bloodPressure: '128/82', status: 'normal' },
      upcomingAppointments: [
        { type: 'cardiologist', date: 'Thursday', provider: 'Dr. Abebe' },
      ],
    },
  },
];

let mockInterval: ReturnType<typeof setInterval> | null = null;

export function startMockSignals(userId: string, delayMs: number = 8000) {
  let index = 0;

  console.log('[Mock] Starting mock signal generation');

  mockInterval = setInterval(async () => {
    if (index >= MOCK_SIGNALS.length) {
      stopMockSignals();
      console.log('[Mock] All mock signals sent');
      return;
    }

    const signal: SignalInput = {
      ...MOCK_SIGNALS[index],
      id: uuidv4(),
      userId,
    };

    console.log(`[Mock] Sending signal ${index + 1}/${MOCK_SIGNALS.length}: ${signal.signalType}`);

    try {
      await processSignal(signal);
    } catch (err) {
      console.error(`[Mock] Error processing signal:`, err);
    }

    index++;
  }, delayMs);
}

export function stopMockSignals() {
  if (mockInterval) {
    clearInterval(mockInterval);
    mockInterval = null;
    console.log('[Mock] Stopped mock signal generation');
  }
}
