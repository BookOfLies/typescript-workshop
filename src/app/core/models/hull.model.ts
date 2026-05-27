export type DamageStatus   = 'reported' | 'scheduled' | 'repairing' | 'fixed';
export type DamageSeverity = 'minor' | 'moderate' | 'severe' | 'critical';

export interface HullDamage {
  id: string;
  location: string;         // e.g. "Section 4-B"
  severity: DamageSeverity;
  description: string;
  status: DamageStatus;
  reportedAt: number;
  scheduledAt?: number;
  repairingAt?: number;
  fixedAt?: number;
}

export interface HullSection {
  id: string;               // 'fore'|'aft'|'port'|'starboard'|'top'|'ventral'
  label: string;
  integrity: number;        // % 0–100
  temperature: number;      // K
}

/** Raw response from /api/hull */
export interface HullData {
  temperature: number;      // K (exterior average)
  pressure: number;         // Pa (interior, nominal ~101 325)
  integrity: number;        // % 0–100
  damages: HullDamage[];
  // Extended sensor fields
  sections: HullSection[];           // per-section integrity & temperature
  microFractures: number;            // cumulative micro-fracture count
  thermalGradient: number;           // K/m — temp differential across hull
  leakRate: number;                  // Pa/s — atmospheric pressure loss rate
  structuralLoad: number;            // MPa — current hull stress
}

/** Enriched by HullAdapter.mapResponse() */
export interface HullSummary extends HullData {
  effectiveIntegrity: number;        // fatigue-adjusted integrity
  criticalSections: string[];        // section labels with integrity < 50 %
  averageSectionIntegrity: number;   // mean across all sections
  atmosphericRisk: 'safe' | 'caution' | 'danger' | 'critical';
  repairUrgency: number;             // 0–100
}
