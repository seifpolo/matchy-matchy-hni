// Mirrors server/engine/types.ts (kept separate so the client bundle never imports server code).
export type SessionStatus = 'lobby' | 'running' | 'paused' | 'finished';

export interface PublicSession {
  id: string; code: string; eventName: string; status: SessionStatus; durationMs: number;
  endsAt: number | null; remainingMs: number; serverNow: number; startedAt: number | null; finishedAt: number | null;
  participantCount: number; totalMatches: number;
  settings: { leaderboardVisible: boolean; allowLateJoin: boolean; hintMode: 'off' | 'after_delay' | 'always' };
}
export interface ShapeView { id: string; name: string; icon: string | null; category: string }
export interface LeaderEntry { rank: number; participantId: string; name: string; code?: string; score: number; matches: number; reachedAt: number; photoUrl?: string | null }
export interface ParticipantState {
  session: PublicSession;
  me: { id: string; name: string; code: string; score: number; matches: number; rank: number | null; photoUrl: string | null };
  assignment: null | { id: string; version: number; shape: ShapeView; assignedAt: number; hintAvailableAt: number | null; reason: string };
  leaderboard: LeaderEntry[] | null;
}
export interface MatchResult { ok: boolean; kind: string; message: string; points?: number; score?: number; partnerName?: string; partnerPhotoUrl?: string | null; retryAfterMs?: number }

export type HintResult =
  | { status: 'partner'; assignmentId: string; partner: { name: string; photoUrl: string | null }; message: string }
  | { status: 'none' | 'off' | 'unavailable'; assignmentId: string | null; message: string }
  | { status: 'locked'; assignmentId: string; availableAt: number; message: string };

export interface AdminSnapshot {
  session: PublicSession & { settings: any; publicUrl: string; createdAt: number; finishReason: string | null };
  stats: { participants: number; connected: number; totalMatches: number; averageScore: number; waitingForCounterpart: number; photos: number };
  participants: { id: string; name: string; code: string; score: number; matches: number; status: 'active' | 'removed'; connected: boolean; lastSeenAt: number; joinedAt: number; shape: string | null; shapeSince: number | null; rank: number | null; photoUrl: string | null }[];
  leaderboard: LeaderEntry[];
  activity: { id: number; type: string; details: any; at: number }[];
}
