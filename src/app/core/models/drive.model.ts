/** Raw response from /api/drive */
export interface DriveData {
  speed: number;              // m/s
  acceleration: number;       // m/s²
  drift: number;              // m/s lateral
  roll: number;               // °/s
  pitch: number;              // °/s
  yaw: number;                // °/s
  heading: number;            // ° 0–360
  status: 'nominal' | 'maneuvering' | 'emergency-evasion';
  // Extended navigation fields
  positionX: number;          // km — relative to mission origin
  positionY: number;          // km
  positionZ: number;          // km
  inertialDamperLoad: number; // % — inertial compensation effort
  navigationMode: 'manual' | 'autopilot' | 'emergency';
  fuelConsumptionRate: number; // kg/s — current propellant draw
  distanceTravelledKm: number; // km — cumulative this session
}

/** Enriched by DriveAdapter.mapResponse() */
export interface DriveSummary extends DriveData {
  speedCategory: 'stop' | 'slow' | 'cruise' | 'fast' | 'maximum';
  totalAngularRate: number;   // °/s — combined roll+pitch+yaw magnitude
  maneuverIntensity: number;  // 0–100
  driftSeverity: 'none' | 'minor' | 'moderate' | 'severe';
  stabilityIndex: number;     // 0–100 — higher = more stable
}
