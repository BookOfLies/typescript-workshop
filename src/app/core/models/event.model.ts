export type ModuleId =
  | 'engine' | 'hull' | 'generator' | 'drive'
  | 'shield' | 'scanner' | 'targeting' | 'weapon'
  | 'comms' | 'syslog' | 'engineer';

export type Severity = 'info' | 'warning' | 'error' | 'critical';

export interface CoreEvent<T = unknown> {
  id: string;
  timestamp: number;
  module: ModuleId;
  eventType: string;
  data: T;
  severity: Severity;
}

export interface ModuleStatus {
  id: ModuleId;
  label: string;
  connected: boolean;
  healthy: boolean;
  errorCount: number;
  lastUpdate: number;
}
