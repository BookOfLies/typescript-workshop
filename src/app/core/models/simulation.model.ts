import type { HullDamage } from './hull.model';
import type { ScannedObject } from './scanner.model';
import type { SyslogEntry } from './syslog.model';

export interface ThrusterSeed {
  baseTemp: number;    // K
  baseAngle: number;   // °
  basePower: number;   // kW
  phaseOffset: number; // noise phase
}

export interface EngineerTodo {
  id: string;
  moduleId: string;
  moduleName: string;
  description: string;
  errorTime: number;
  resolved: boolean;
}

export interface SimulationState {
  version: number;      // increment on breaking changes
  deathCount: number;
  shipName: string;
  startTime: number;
  tick: number;

  // Engine
  engineThrottle: number;         // 0–100
  engineThrusterSeeds: ThrusterSeed[];

  // Hull
  hullIntegrity: number;          // 0–100
  hullDamages: HullDamage[];
  hullBaseTemp: number;           // K
  hullLastImpactTime: number;

  // Generator
  generatorLoad: number;          // 0–1
  generatorCapacity: number;      // kW
  generatorFuelLevel: number;     // %
  generatorBaseTemp: number;      // K

  // Drive
  driveSpeed: number;             // m/s
  driveDrift: number;
  driveHeading: number;           // °
  driveRoll: number;
  drivePitch: number;
  driveYaw: number;
  driveEvasionEnd: number;        // timestamp ms, 0 if none

  // Shield
  shieldIntegrity: number;        // %
  shieldLastHitTime: number;

  // Weapon
  weaponTemperature: number;      // K
  weaponLastFireTime: number;
  weaponShotsFired: number;
  weaponCooling: boolean;

  // Scanner (transient but persisted across ticks)
  scannerObjects: ScannedObject[];
  scannerLastSpawnTime: number;

  // Targeting
  targetingTargetId: string | null;
  targetingLockStart: number;     // timestamp

  // Comms – mostly static, seeded once
  commsChannelSeeds: number[];    // signal-strength seeds per channel

  // System log
  syslogEntries: SyslogEntry[];

  // Engineer todo list
  engineerTodos: EngineerTodo[];
}

export const SIMULATION_VERSION = 3;

export function defaultSimulationState(): SimulationState {
  const r = () => Math.random();
  return {
    version: SIMULATION_VERSION,
    deathCount: 0,
    shipName: 'UES PROMETHEUS',
    startTime: Date.now(),
    tick: 0,

    engineThrottle: 40 + r() * 30,
    engineThrusterSeeds: Array.from({ length: 18 }, () => ({
      baseTemp: 900 + r() * 200,
      baseAngle: (r() - 0.5) * 30,
      basePower: 20 + r() * 15,
      phaseOffset: r() * Math.PI * 2,
    })),

    hullIntegrity: 90 + r() * 10,
    hullDamages: [],
    hullBaseTemp: 250 + r() * 50,
    hullLastImpactTime: 0,

    generatorLoad: 0.5 + r() * 0.3,
    generatorCapacity: 4000 + r() * 500,
    generatorFuelLevel: 75 + r() * 20,
    generatorBaseTemp: 350 + r() * 50,

    driveSpeed: 200 + r() * 100,
    driveDrift: (r() - 0.5) * 2,
    driveHeading: r() * 360,
    driveRoll: (r() - 0.5) * 0.5,
    drivePitch: (r() - 0.5) * 0.5,
    driveYaw: (r() - 0.5) * 0.5,
    driveEvasionEnd: 0,

    shieldIntegrity: 80 + r() * 20,
    shieldLastHitTime: 0,

    weaponTemperature: 290 + r() * 20,
    weaponLastFireTime: 0,
    weaponShotsFired: 0,
    weaponCooling: false,

    scannerObjects: [],
    scannerLastSpawnTime: 0,

    targetingTargetId: null,
    targetingLockStart: 0,

    commsChannelSeeds: Array.from({ length: 4 }, () => r()),

    syslogEntries: [],
    engineerTodos: [],
  };
}
