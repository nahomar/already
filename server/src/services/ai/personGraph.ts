/**
 * Person Graph — who matters in the user's life.
 *
 * JARVIS recognized everyone on sight: Pepper, Rhodey, Happy, Obadiah.
 * Remembered every relationship, every context, every preference.
 *
 * This service tracks:
 *   - Entities (people) the user interacts with
 *   - Relationships (partner, parent, colleague, doctor, etc.)
 *   - Context history (last contact, common topics, ongoing threads)
 *   - Preferences (gift ideas, dietary, schedule)
 *   - Important dates (birthday, anniversary, milestones)
 *
 * Data flows in from:
 *   - Gmail (email senders → auto-extract contacts)
 *   - Calendar (attendees)
 *   - Contacts API (names, phones, addresses)
 *   - Manual additions via voice ("Remember my sister Mariam's birthday is March 12")
 *
 * Backed by the same StorageBackend as memory — same swap story for pgvector.
 */

import { v4 as uuidv4 } from 'uuid';

export type Relationship =
  | 'partner'
  | 'parent'
  | 'child'
  | 'sibling'
  | 'family_other'
  | 'friend'
  | 'colleague'
  | 'manager'
  | 'report'
  | 'client'
  | 'vendor'
  | 'doctor'
  | 'caregiver'
  | 'acquaintance'
  | 'unknown';

export interface Person {
  id: string;
  userId: string;              // owner
  displayName: string;
  aliases: string[];           // "Mom", "Mariam", "Dr. Patel"
  relationship: Relationship;
  emails: string[];
  phones: string[];
  addresses: string[];
  importantDates: ImportantDate[];
  preferences: Record<string, string>;  // { dietary: "vegetarian", coffee: "oat latte" }
  notes: string[];
  lastInteractionAt: string | null;
  interactionCount: number;
  importance: number;          // 0-1 — how often do we see this person
  createdAt: string;
  updatedAt: string;
  metadata?: Record<string, unknown>;
}

export interface ImportantDate {
  type: 'birthday' | 'anniversary' | 'death' | 'milestone' | 'other';
  label: string;
  month: number;       // 1-12
  day: number;         // 1-31
  year?: number;
}

class PersonGraphService {
  // userId → Map<personId, Person>
  private store = new Map<string, Map<string, Person>>();
  // userId → email/phone/alias → personId
  private index = new Map<string, Map<string, string>>();

  private getPersons(userId: string): Map<string, Person> {
    let m = this.store.get(userId);
    if (!m) {
      m = new Map();
      this.store.set(userId, m);
    }
    return m;
  }

  private getIndex(userId: string): Map<string, string> {
    let m = this.index.get(userId);
    if (!m) {
      m = new Map();
      this.index.set(userId, m);
    }
    return m;
  }

  private indexPerson(userId: string, person: Person): void {
    const idx = this.getIndex(userId);
    idx.set(person.displayName.toLowerCase(), person.id);
    for (const alias of person.aliases) idx.set(alias.toLowerCase(), person.id);
    for (const email of person.emails) idx.set(email.toLowerCase(), person.id);
    for (const phone of person.phones) idx.set(phone, person.id);
  }

  async upsert(userId: string, input: Partial<Person> & { displayName: string }): Promise<Person> {
    const persons = this.getPersons(userId);
    const idx = this.getIndex(userId);

    // Try to find existing by alias/email
    let existing: Person | null = null;
    const candidates = [
      input.displayName.toLowerCase(),
      ...(input.aliases || []).map(a => a.toLowerCase()),
      ...(input.emails || []).map(e => e.toLowerCase()),
      ...(input.phones || []),
    ];

    for (const key of candidates) {
      const personId = idx.get(key);
      if (personId) {
        existing = persons.get(personId) ?? null;
        if (existing) break;
      }
    }

    if (existing) {
      // Merge
      existing.aliases = Array.from(new Set([...existing.aliases, ...(input.aliases || [])]));
      existing.emails = Array.from(new Set([...existing.emails, ...(input.emails || [])]));
      existing.phones = Array.from(new Set([...existing.phones, ...(input.phones || [])]));
      existing.addresses = Array.from(new Set([...existing.addresses, ...(input.addresses || [])]));
      if (input.relationship && input.relationship !== 'unknown') {
        existing.relationship = input.relationship;
      }
      if (input.importantDates) {
        existing.importantDates = Array.from(
          new Map(
            [...existing.importantDates, ...input.importantDates].map(d => [
              `${d.type}-${d.month}-${d.day}`,
              d,
            ])
          ).values()
        );
      }
      if (input.preferences) {
        existing.preferences = { ...existing.preferences, ...input.preferences };
      }
      if (input.notes) existing.notes = [...existing.notes, ...input.notes];
      existing.updatedAt = new Date().toISOString();

      this.indexPerson(userId, existing);
      return existing;
    }

    // Create new
    const person: Person = {
      id: uuidv4(),
      userId,
      displayName: input.displayName,
      aliases: input.aliases || [],
      relationship: input.relationship || 'unknown',
      emails: input.emails || [],
      phones: input.phones || [],
      addresses: input.addresses || [],
      importantDates: input.importantDates || [],
      preferences: input.preferences || {},
      notes: input.notes || [],
      lastInteractionAt: null,
      interactionCount: 0,
      importance: input.importance ?? 0.3,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      metadata: input.metadata,
    };

    persons.set(person.id, person);
    this.indexPerson(userId, person);
    return person;
  }

  async recordInteraction(
    userId: string,
    personIdentifier: string,
    medium: 'email' | 'phone' | 'text' | 'meeting' | 'mention' = 'mention'
  ): Promise<Person | null> {
    const person = await this.find(userId, personIdentifier);
    if (!person) return null;

    person.lastInteractionAt = new Date().toISOString();
    person.interactionCount += 1;
    // Importance nudges up on each interaction (capped)
    person.importance = Math.min(1, person.importance + 0.02);
    person.updatedAt = new Date().toISOString();

    return person;
  }

  async find(userId: string, identifier: string): Promise<Person | null> {
    const idx = this.getIndex(userId);
    const personId = idx.get(identifier.toLowerCase()) ?? idx.get(identifier);
    if (!personId) return null;
    return this.getPersons(userId).get(personId) ?? null;
  }

  async list(userId: string): Promise<Person[]> {
    return Array.from(this.getPersons(userId).values()).sort(
      (a, b) => b.importance - a.importance
    );
  }

  async byRelationship(userId: string, relationship: Relationship): Promise<Person[]> {
    return (await this.list(userId)).filter(p => p.relationship === relationship);
  }

  async upcomingDates(userId: string, withinDays: number = 30): Promise<
    Array<{ person: Person; date: ImportantDate; daysUntil: number }>
  > {
    const now = new Date();
    const currentYear = now.getFullYear();
    const todayMs = now.getTime();

    const persons = await this.list(userId);
    const results: Array<{ person: Person; date: ImportantDate; daysUntil: number }> = [];

    for (const person of persons) {
      for (const date of person.importantDates) {
        let upcoming = new Date(currentYear, date.month - 1, date.day);
        if (upcoming.getTime() < todayMs) {
          upcoming = new Date(currentYear + 1, date.month - 1, date.day);
        }
        const daysUntil = Math.ceil((upcoming.getTime() - todayMs) / (1000 * 60 * 60 * 24));
        if (daysUntil <= withinDays) {
          results.push({ person, date, daysUntil });
        }
      }
    }

    return results.sort((a, b) => a.daysUntil - b.daysUntil);
  }

  async remove(userId: string, personId: string): Promise<boolean> {
    const persons = this.getPersons(userId);
    const person = persons.get(personId);
    if (!person) return false;

    persons.delete(personId);
    // Remove from index
    const idx = this.getIndex(userId);
    for (const [key, id] of idx) {
      if (id === personId) idx.delete(key);
    }
    return true;
  }
}

export const personGraph = new PersonGraphService();
