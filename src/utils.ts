import { AttendanceEvent, Attendee, AttendanceStatus } from './types';

// Helper to format date to YYYY-MM-DD
export const formatDateString = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

// Parse YYYY-MM-DD string to Date object
export const parseDateString = (dateStr: string): Date => {
  const [year, month, day] = dateStr.split('-').map(Number);
  return new Date(year, month - 1, day);
};

// Get Monday and Sunday date string of the week containing the given date
export const getWeekRange = (dateStr: string): { start: string; end: string } => {
  const date = parseDateString(dateStr);
  const day = date.getDay();
  // Adjust so Monday is first day of week (day = 1) and Sunday is last day (day = 0 -> 7)
  const dayIndex = day === 0 ? 7 : day;
  
  const monday = new Date(date);
  monday.setDate(date.getDate() - dayIndex + 1);
  
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  
  return {
    start: formatDateString(monday),
    end: formatDateString(sunday),
  };
};

// Get the first and last day of the month containing the given date
export const getMonthRange = (dateStr: string): { start: string; end: string } => {
  const date = parseDateString(dateStr);
  const year = date.getFullYear();
  const month = date.getMonth();
  
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  
  return {
    start: formatDateString(firstDay),
    end: formatDateString(lastDay),
  };
};

// Check if a date string is within a range (inclusive)
export const isDateInRange = (dateStr: string, startStr: string, endStr: string): boolean => {
  return dateStr >= startStr && dateStr <= endStr;
};

// Aggregate attendance metrics
export interface AttendanceMetrics {
  totalEvents: number;
  totalCheckins: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  presentRate: number; // percentage
}

export const calculateMetrics = (events: AttendanceEvent[]): AttendanceMetrics => {
  let totalEvents = events.length;
  let totalCheckins = 0;
  let presentCount = 0;
  let absentCount = 0;
  let lateCount = 0;

  events.forEach((event) => {
    event.attendees.forEach((att) => {
      totalCheckins++;
      if (att.status === 'present') presentCount++;
      else if (att.status === 'absent') absentCount++;
      else if (att.status === 'late') lateCount++;
    });
  });

  const presentRate = totalCheckins > 0 ? Math.round(((presentCount + lateCount * 0.5) / totalCheckins) * 100) : 0;

  return {
    totalEvents,
    totalCheckins,
    presentCount,
    absentCount,
    lateCount,
    presentRate,
  };
};

// Helper to parse duration string (e.g. "90 phút", "2 giờ") to minutes
export const parseDurationToMinutes = (durationStr: string): number => {
  if (!durationStr) return 0;
  const clean = durationStr.toLowerCase().trim();
  if (clean.includes('giờ') || clean.includes('g') || clean.includes('hour') || clean.includes('h')) {
    const num = parseFloat(clean.replace(/[^0-9.]/g, ''));
    return isNaN(num) ? 0 : Math.round(num * 60);
  }
  const num = parseInt(clean.replace(/[^0-9]/g, ''), 10);
  return isNaN(num) ? 0 : num;
};

// Aggregate activity metrics (No longer needs attendance statuses)
export interface ActivityMetrics {
  totalEvents: number;
  totalDurationMinutes: number;
  totalCompanionsCount: number;
}

// Calculate metrics specifically for the logged activities
export const calculatePersonalMetrics = (events: AttendanceEvent[]): ActivityMetrics => {
  const totalEvents = events.length;
  let totalDurationMinutes = 0;
  const companionSet = new Set<string>();

  events.forEach((event) => {
    totalDurationMinutes += parseDurationToMinutes(event.expectedDuration);
    
    event.attendees.forEach((att) => {
      const isComp = att.isCompanion === true || 
                     (att.isCompanion === undefined && !att.name.includes("Tôi") && !att.name.includes("Cá nhân"));
      if (isComp) {
        const name = att.name.trim();
        if (name) companionSet.add(name);
      }
    });
  });

  return {
    totalEvents,
    totalDurationMinutes,
    totalCompanionsCount: companionSet.size,
  };
};

// Aggregate reports per companion
export interface CompanionSummary {
  name: string;
  totalEventsJoined: number;
  relationPercentage: number; // percentage of total user events they joined
}

export const getCompanionSummaries = (events: AttendanceEvent[]): CompanionSummary[] => {
  const summaryMap: Record<string, number> = {};
  let totalUserEvents = events.length;

  events.forEach((event) => {
    event.attendees.forEach((att) => {
      // It's a companion if explicitly marked, or legacy attendee that is not the user
      const isComp = att.isCompanion === true || 
                     (att.isCompanion === undefined && !att.name.includes("Tôi") && !att.name.includes("Cá nhân"));
      if (isComp) {
        const name = att.name.trim();
        if (!name) return;
        summaryMap[name] = (summaryMap[name] || 0) + 1;
      }
    });
  });

  return Object.entries(summaryMap)
    .map(([name, count]) => {
      const relationPercentage = totalUserEvents > 0 ? Math.round((count / totalUserEvents) * 100) : 0;
      return {
        name,
        totalEventsJoined: count,
        relationPercentage,
      };
    })
    .sort((a, b) => b.totalEventsJoined - a.totalEventsJoined);
};

// Aggregate reports per attendee
export interface AttendeeSummary {
  name: string;
  totalEvents: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  attendanceRate: number;
}

export const getAttendeeSummaries = (events: AttendanceEvent[]): AttendeeSummary[] => {
  const summaryMap: Record<string, { total: number; present: number; absent: number; late: number }> = {};

  events.forEach((event) => {
    event.attendees.forEach((att) => {
      const name = att.name.trim();
      if (!name) return;
      if (!summaryMap[name]) {
        summaryMap[name] = { total: 0, present: 0, absent: 0, late: 0 };
      }
      summaryMap[name].total++;
      if (att.status === 'present') summaryMap[name].present++;
      else if (att.status === 'absent') summaryMap[name].absent++;
      else if (att.status === 'late') summaryMap[name].late++;
    });
  });

  return Object.entries(summaryMap)
    .map(([name, stats]) => {
      const attendanceRate = stats.total > 0 ? Math.round(((stats.present + stats.late * 0.5) / stats.total) * 100) : 0;
      return {
        name,
        totalEvents: stats.total,
        presentCount: stats.present,
        absentCount: stats.absent,
        lateCount: stats.late,
        attendanceRate,
      };
    })
    .sort((a, b) => b.attendanceRate - a.attendanceRate);
};
