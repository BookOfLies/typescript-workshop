export type TargetingSolution = 'none' | 'acquiring' | 'locked' | 'firing';

/** Raw response from /api/targeting */
export interface TargetingData {
  targetId: string | null;
  targetName: string | null;
  targetType: string | null;
  lockStrength: number;          // % 0–100
  distance: number;              // km
  bearing: number;               // °
  solution: TargetingSolution;
  timeToImpact: number | null;   // s
  // Extended fire-control fields
  targetVelocity: number;        // m/s — relative closing velocity
  targetAcceleration: number;    // m/s² — estimated
  interceptBearing: number;      // ° — lead angle for intercept solution
  firingWindowSeconds: number | null; // s — time remaining in optimal fire window
  iffStatus: 'friend' | 'foe' | 'unknown' | 'neutral';
  computationLoad: number;       // % — fire-control CPU utilisation
  sensorFusion: number;          // % — multi-sensor confidence
  weaponLinkStatus: 'linked' | 'degraded' | 'severed';
}

/** Enriched by TargetingAdapter.mapResponse() */
export interface TargetingSummary extends TargetingData {
  lockQuality: 'poor' | 'fair' | 'good' | 'excellent';
  engagementReady: boolean;
  closingRateMs: number;         // m/s — derived from distance + velocity
  killProbability: number;       // % — rough estimate
  threatVector: 'inbound' | 'outbound' | 'crossing' | 'stationary';
}
