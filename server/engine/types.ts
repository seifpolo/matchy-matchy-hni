export type SessionStatus = 'lobby' | 'running' | 'paused' | 'finished';
export type HintMode = 'off' | 'after_delay' | 'always';

export interface SessionSettings {
  maxParticipants: number | null;
  categories: string[]; // empty = all
  allowLateJoin: boolean;
  leaderboardVisible: boolean;
  hintMode: HintMode;
}

export interface PublicSession {
  id: string;
  code: string;
  eventName: string;
  status: SessionStatus;
  durationMs: number;
  endsAt: number | null;
  remainingMs: number;
  serverNow: number;
  startedAt: number | null;
  finishedAt: number | null;
  participantCount: number;
  totalMatches: number;
  settings: Pick<SessionSettings, 'leaderboardVisible' | 'allowLateJoin' | 'hintMode'>;
}

export interface ShapeView { id: string; name: string; icon: string | null; category: string }

export interface LeaderEntry {
  rank: number;
  participantId: string;
  name: string;
  code?: string;
  score: number;
  matches: number;
  reachedAt: number;
  photoUrl?: string | null;
}

export interface ParticipantState {
  session: PublicSession;
  me: { id: string; name: string; code: string; score: number; matches: number; rank: number | null; photoUrl: string | null };
  assignment: null | { id: string; version: number; shape: ShapeView; assignedAt: number; hintAvailableAt: number | null; reason: string };
  leaderboard: LeaderEntry[] | null;
}

export type MatchKind =
  | 'match' | 'already_matched'
  | 'no_match' | 'just_missed' | 'not_found' | 'self' | 'stale' | 'no_shape' | 'target_unavailable'
  | 'not_started' | 'paused' | 'time_up' | 'rate_limited' | 'invalid_code';

export interface MatchResult {
  ok: boolean;
  kind: MatchKind;
  message: string;
  points?: number;
  score?: number;
  partnerName?: string;
  partnerPhotoUrl?: string | null;
  retryAfterMs?: number;
}

export type HintResult =
  | { status: 'partner'; assignmentId: string; partner: { name: string; photoUrl: string | null }; message: string }
  | { status: 'none' | 'off' | 'unavailable'; assignmentId: string | null; message: string }
  | { status: 'locked'; assignmentId: string; availableAt: number; message: string };

export interface Broadcaster {
  participantState(pid: string, state: ParticipantState): void;
  participantEvent(pid: string, event: string, payload: unknown): void;
  sessionEvent(sessionId: string, event: string, payload: unknown): void;
  adminDirty(sessionId: string): void;
  kick(pid: string): void;
}

export const nullBroadcaster: Broadcaster = {
  participantState() {}, participantEvent() {}, sessionEvent() {}, adminDirty() {}, kick() {},
};

export class GameError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message); }
}
