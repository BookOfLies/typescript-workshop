import type { ModuleId, Severity } from './event.model';

export interface SyslogEntry {
  id: string;
  timestamp: number;
  level: Severity;
  message: string;
  source: ModuleId;
}

/** Raw response from /api/syslog */
export interface SyslogData {
  entries: SyslogEntry[];
  // Extended log-management fields
  errorRatePerMin: number;          // errors/min over last 5 min window
  warningRatePerMin: number;        // warnings/min
  totalEntries: number;             // full log length (may exceed entries[])
  diskUsagePercent: number;         // % — log storage utilisation
  criticalUnacknowledged: number;   // critical entries not yet ack'd
  categorySummary: Record<string, number>; // entry count per source module
  lastFlushTimestamp: number;       // epoch ms — last log compaction
}

/** Enriched by SyslogAdapter.mapResponse() */
export interface SyslogSummary extends SyslogData {
  mostActiveSource: string | null;
  recentErrorCount: number;         // errors in last 5 visible entries
  alertLevel: 'normal' | 'elevated' | 'high' | 'critical';
  logHealth: 'healthy' | 'noisy' | 'flooding' | 'silent';
}
