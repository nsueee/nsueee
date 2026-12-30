import type { AnswerPayload, AnswerType } from '../src/templates.ts';

export type PresetStatus = 'active' | 'pending_approval' | 'disabled';

export interface VerificationMeta {
  status: 'live_verified' | 'held' | 'user_verified_exception';
  checkedAt: string; // YYYY-MM-DD
  quote?: string;
  note?: string;
}

export interface PresetEntry {
  id: string;
  type: AnswerType;
  topic: string;
  status: PresetStatus;
  /** Short 1-line English summary for review tables & UI preview */
  shortSummary: string;
  /** At least 10 natural English, Banglish, and mixed question variants */
  variants: string[];
  keywords: string[];
  synonyms: string[];
  /** Words that disqualify this preset so near-miss questions never get a wrong answer */
  blockerWords: string[];
  sourceUrl: string;
  lastVerified: string; // YYYY-MM-DD
  /** YYYY-MM-DD when a date-bound entry expires, or null for evergreen policies */
  expiry: string | null;
  followUps: string[];
  /** Optional warning if the fact rests on an older document (e.g. 2018 guideline, 2015 page, 2025 sheet) */
  oldDocFlag?: string;
  /** Optional live-verification record written by verifier pass */
  verification?: VerificationMeta;
  payload: AnswerPayload;
}
