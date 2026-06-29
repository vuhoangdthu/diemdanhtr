export type AttendanceStatus = 'present' | 'absent' | 'late';

export interface Attendee {
  name: string;
  status: AttendanceStatus;
  isCompanion?: boolean; // True if this is a companion/co-participant, false/undefined if personal attendance
}

export interface ProofFile {
  id: string;
  name: string;
  driveUrl: string;
  thumbnailUrl?: string;
}

export interface AttendanceEvent {
  id: string;
  title: string;
  date: string;         // YYYY-MM-DD
  expectedDuration: string; // e.g. "90 phút" or "2 giờ"
  startTime: string;    // HH:MM
  endTime: string;      // HH:MM
  attendees: Attendee[];
  proofFiles: ProofFile[];
  notes?: string;
  createdAt: string;
}

export interface AttendanceDatabase {
  events: AttendanceEvent[];
  lastSyncedAt?: string;
}
