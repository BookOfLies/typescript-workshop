export type ObjectType  = 'asteroid' | 'meteor' | 'debris' | 'ship' | 'station';
export type ThreatLevel = 'none' | 'low' | 'medium' | 'high' | 'critical';
export type ObjectSize  = 'small' | 'medium' | 'large';

export interface ScannedObject {
  id: string;
  type: ObjectType;
  name: string;
  distance: number;   // km
  velocity: number;   // km/s (closing speed, positive = approaching)
  bearing: number;    // ° 0–360
  size: ObjectSize;
  threat: ThreatLevel;
}

export interface ClosestApproach {
  name: string;
  distance: number;    // km
  etaSeconds: number;  // s
}

/** Raw response from /api/scanner */
export interface ScannerData {
  objects: ScannedObject[];
  scanRange: number;           // km
  status: 'nominal' | 'degraded' | 'offline';
  // Extended sensor fields
  resolutionMode: 'passive' | 'active' | 'deep-scan';
  sweepAngle: number;          // ° — current arc sweep width
  interferenceLevel: number;   // % — EM interference degrading scan
  processingLoad: number;      // % — sensor-compute utilisation
  frequencyBand: 'low' | 'mid' | 'high';
  totalTrackedSession: number; // cumulative contacts seen this session
}

/** Enriched by ScannerAdapter.mapResponse() */
export interface ScannerSummary extends ScannerData {
  threatSummary: Record<ThreatLevel, number>; // count per threat level
  closestApproach: ClosestApproach | null;
  incomingCount: number;       // objects with velocity > 0
  scanCoverage: number;        // % — objects in range vs theoretical max
  averageClosingSpeed: number; // km/s across all tracked contacts
}
