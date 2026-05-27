/** Raw response from /api/generator */
export interface GeneratorData {
  temperature: number;       // K
  output: number;            // kW current output
  capacity: number;          // kW rated max
  efficiency: number;        // %
  fuelLevel: number;         // %
  status: 'nominal' | 'warning' | 'critical' | 'offline';
  // Extended sensor fields
  voltage: number;           // V — DC bus voltage
  current: number;           // A — total current draw
  powerFactor: number;       // 0.0–1.0
  rpm: number;               // rev/min — generator shaft speed
  coolingFlow: number;       // L/min — coolant flow rate
  batteryReserve: number;    // % — backup battery charge
  harmonicDistortion: number; // % — total harmonic distortion (THD)
}

/** Enriched by GeneratorAdapter.mapResponse() */
export interface GeneratorSummary extends GeneratorData {
  loadFraction: number;       // output / capacity (0–1)
  apparentPower: number;      // kVA — output / powerFactor
  thermalMargin: number;      // % — distance from critical temp
  fuelBurnRatePerHr: number;  // % per hour — estimated consumption rate
  timeToEmptyMin: number | null; // minutes until fuel exhausted
  overallHealth: 'good' | 'degraded' | 'critical';
}
