export type WeaponStatus = 'ready' | 'cooling' | 'charging' | 'firing' | 'offline';

/** Raw response from /api/weapon */
export interface WeaponData {
  powerConsumption: number;    // kW
  temperature: number;         // K
  cooldown: number;            // % (100 = fully cooled, 0 = just fired)
  chargeLevel: number;         // % 0–100
  status: WeaponStatus;
  shotsFired: number;
  // Extended weapon-system fields
  ammoReserve: number;         // rounds remaining
  barrelWear: number;          // % — cumulative barrel degradation
  heatDissipation: number;     // kW — active cooling rate
  safetyStatus: 'armed' | 'safe' | 'lockout';
  firingMode: 'single' | 'burst' | 'continuous';
  muzzleVelocity: number;      // m/s
  powerCellCharge: number;     // %
  lastFireTimestamp: number | null; // epoch ms
}

/** Enriched by WeaponAdapter.mapResponse() */
export interface WeaponSummary extends WeaponData {
  combatReady: boolean;
  overheatRisk: 'none' | 'low' | 'moderate' | 'high' | 'critical';
  ammoStatus: 'full' | 'adequate' | 'low' | 'empty';
  cooldownRemainingSeconds: number;
  effectiveDpsKJ: number;      // kJ/s — rough damage-per-second estimate
}
