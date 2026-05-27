export interface ShieldFaces {
  fore: number;        // % 0–100
  aft: number;
  port: number;
  starboard: number;
}

/** Raw response from /api/shield */
export interface ShieldData {
  integrity: number;            // % 0–100 (overall)
  powerConsumption: number;     // kW
  rechargeRate: number;         // %/s
  status: 'nominal' | 'charging' | 'depleted' | 'overload' | 'offline';
  // Extended sensor fields
  sections: ShieldFaces;        // per-face integrity %
  frequencyTHz: number;         // oscillation frequency (optimal ~450 THz)
  capacitorCharge: number;      // % — stored energy for burst absorption
  emitterHealth: number[];      // 4 emitters, each 0–100 %
  lastHitSection: string | null; // face that last took damage
  totalDamageAbsorbedKJ: number; // kJ — session cumulative absorption
}

/** Enriched by ShieldAdapter.mapResponse() */
export interface ShieldSummary extends ShieldData {
  weakestSection: { name: string; integrity: number };
  emittersDegraded: number;       // count of emitters < 70 %
  frequencyOptimal: boolean;      // within 5 % of 450 THz
  effectiveCapacity: number;      // % — average of emitter health scores
  projectedDepleteSeconds: number | null; // s until depletion at current drain
}
