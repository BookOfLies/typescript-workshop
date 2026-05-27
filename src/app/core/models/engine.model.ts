export interface ThrusterState {
  id: number;               // 1–18
  temperature: number;      // K
  angle: number;            // degrees −45…45
  powerConsumption: number; // kW
  status: 'nominal' | 'warning' | 'critical' | 'offline';
}

/** Raw response from /api/engine */
export interface EngineData {
  thrusters: ThrusterState[];
  totalPowerConsumption: number; // kW
  throttle: number;              // 0–100 %
  status: 'nominal' | 'warning' | 'critical';
  // Extended sensor fields
  nozzleExitTemp: number;        // K — exhaust nozzle temperature
  fuelFlowRate: number;          // kg/s — propellant consumption rate
  combustionPressure: number;    // bar — combustion chamber pressure
  burnTimeSeconds: number;       // s — cumulative ignition time this session
  startupCycles: number;         // count — ignition events since boot
}

/** Enriched by EngineAdapter.mapResponse() */
export interface EngineSummary extends EngineData {
  nominalThrusterCount: number;  // status === 'nominal'
  overTempThrusterCount: number; // temperature > 1400 K
  criticalThrusterCount: number; // status === 'critical'
  efficiency: number;            // % — actual vs theoretical thrust
  thermalIndex: number;          // 0–100 — aggregate thermal stress score
  thrusterLoadBalance: number;   // 0–100 — 100 = perfectly balanced power draw
  estimatedThrustKN: number;     // kN — rough thrust estimate
}
