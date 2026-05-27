import { HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { inject } from '@angular/core';
import { of } from 'rxjs';
import { SimulationService } from '../services/simulation.service';
import { SimulationState } from '../models/simulation.model';
import { smoothNoise, logApproach, polyRise, clamp } from '../services/ship-math';
import { EngineData, ThrusterState } from '../models/engine.model';
import { HullData, HullSection } from '../models/hull.model';
import { GeneratorData } from '../models/generator.model';
import { DriveData } from '../models/drive.model';
import { ShieldData } from '../models/shield.model';
import { ScannerData } from '../models/scanner.model';
import { TargetingData } from '../models/targeting.model';
import { WeaponData } from '../models/weapon.model';
import { CommsData, CommsChannel, CrewMember, CrewStatus } from '../models/comms.model';
import { SyslogData } from '../models/syslog.model';
import { EngineerData } from '../models/engineer.model';

// ── Static comms data ──────────────────────────────────────────────────────
const CHANNEL_DEFS = [
  { id: 'ch1', name: 'Bridge',        frequency: 156.8, active: true,  encrypted: false },
  { id: 'ch2', name: 'Engineering',   frequency: 162.0, active: true,  encrypted: false },
  { id: 'ch3', name: 'Medical',       frequency: 155.3, active: false, encrypted: false },
  { id: 'ch4', name: 'Fleet Command', frequency: 171.1, active: false, encrypted: true  },
];
const CREW_DEFS: Omit<CrewMember, 'status'>[] = [
  { id: 'c1', name: 'Capt. T. Vance',  rank: 'Captain',   role: 'Commanding Officer', location: 'Bridge' },
  { id: 'c2', name: 'Lt. R. Chen',      rank: 'Lieutenant',role: 'Chief Engineer',    location: 'Engineering' },
  { id: 'c3', name: 'Ens. M. Torres',   rank: 'Ensign',    role: 'Pilot',             location: 'Bridge' },
  { id: 'c4', name: 'Dr. A. Okafor',    rank: 'Doctor',    role: 'Medical Officer',   location: 'Sickbay' },
  { id: 'c5', name: 'Cpl. S. Nakamura',rank: 'Corporal',  role: 'Security',          location: 'Deck 3' },
  { id: 'c6', name: 'Ens. L. Petrov',  rank: 'Ensign',    role: 'Weapons Officer',   location: 'Bridge' },
];
const CREW_STATUSES: CrewStatus[] = ['on-duty', 'on-duty', 'on-duty', 'on-duty', 'off-duty', 'on-break'];
const INCOMING_MSGS = [
  'Fleet Dispatch: Course correction approved.',
  'Starbase Relay: Acknowledge receipt of last burst.',
  'Fleet Dispatch: Sector patrol extended by 4 hours.',
  'UES Endurance: Requesting visual confirmation.',
];

const SECTION_IDS    = ['fore', 'aft', 'port', 'starboard', 'top', 'ventral'] as const;
const SECTION_LABELS = ['Fore Section', 'Aft Section', 'Port Side', 'Starboard Side', 'Top Deck', 'Ventral'];

// ── Build functions ────────────────────────────────────────────────────────

function buildEngine(s: SimulationState): EngineData {
  const throttle = s.engineThrottle / 100;
  const tick = s.tick;
  let totalPower = 0;
  const thrusters: ThrusterState[] = s.engineThrusterSeeds.map((seed, i) => {
    const noise  = smoothNoise(tick, seed.phaseOffset);
    const noise2 = smoothNoise(tick, seed.phaseOffset + 3.7);
    const angle  = clamp(seed.baseAngle + 5 * Math.sin(tick * 0.08 + seed.phaseOffset) + noise, -45, 45);
    const tempBase = seed.baseTemp * (1 + 0.4 * polyRise(throttle, 1.5))
                   * (1 + 0.08 * Math.sin(angle * Math.PI / 90));
    const temp = clamp(tempBase * (1 + 0.05 * noise2), 290, 2200);
    const power = clamp(seed.basePower * polyRise(throttle, 2) * (1 + 0.08 * noise), 0, 120);
    totalPower += power;
    const status = temp > 1500 ? 'critical' : temp > 1200 ? 'warning' : 'nominal';
    return { id: i + 1, temperature: temp, angle, powerConsumption: power, status } as ThrusterState;
  });
  const status = thrusters.some(t => t.status === 'critical') ? 'critical'
               : thrusters.some(t => t.status === 'warning')  ? 'warning' : 'nominal';

  // Extended fields
  const nozzleExitTemp = clamp(1800 * polyRise(throttle, 1.2) * (1 + 0.03 * smoothNoise(tick, 99)), 300, 2200);
  const fuelFlowRate   = clamp(throttle * 4.8 * (1 + 0.04 * smoothNoise(tick, 77)), 0, 5.5);
  const combustionPressure = clamp(throttle * 120 * (1 + 0.02 * smoothNoise(tick, 88)), 0, 135); // bar
  const burnTimeSeconds    = tick * (s.engineThrottle > 5 ? 1 : 0);
  const startupCycles      = Math.floor(tick / 300) + 1;

  return {
    thrusters, totalPowerConsumption: totalPower,
    throttle: s.engineThrottle, status,
    nozzleExitTemp, fuelFlowRate, combustionPressure, burnTimeSeconds, startupCycles,
  };
}

function buildHull(s: SimulationState): HullData {
  const tick = s.tick;
  const noise = smoothNoise(tick, 42);
  const dtImpact = (Date.now() - s.hullLastImpactTime) / 1000;
  const impactHeat = 600 * Math.exp(-0.02 * dtImpact);
  const temp = clamp(s.hullBaseTemp + impactHeat + s.hullBaseTemp * 0.03 * noise, 200, 1500);
  const integFrac = s.hullIntegrity / 100;
  const pressure  = 101_325 * Math.pow(integFrac, 0.5) * (1 + 0.005 * noise);

  // Extended fields
  const sections: HullSection[] = SECTION_IDS.map((id, i) => ({
    id,
    label: SECTION_LABELS[i],
    integrity: clamp(s.hullIntegrity * (1 + 0.25 * smoothNoise(tick, i * 13 + 5)), 0, 100),
    temperature: clamp(temp * (1 + 0.12 * smoothNoise(tick, i * 7 + 3)), 200, 1500),
  }));
  const microFractures    = s.hullDamages.length * 3 + Math.floor(tick / 120);
  const thermalGradient   = clamp(impactHeat * 0.04 + s.hullBaseTemp * 0.001, 0, 50); // K/m
  const leakRate          = clamp((101_325 - pressure) * 0.0001, 0, 5);  // Pa/s
  const structuralLoad    = clamp(100 - s.hullIntegrity * 0.8 + 20 * smoothNoise(tick, 11), 5, 250); // MPa

  return {
    temperature: temp, pressure: clamp(pressure, 0, 110_000),
    integrity: s.hullIntegrity, damages: s.hullDamages,
    sections, microFractures, thermalGradient, leakRate, structuralLoad,
  };
}

function buildGenerator(s: SimulationState): GeneratorData {
  const tick = s.tick;
  const noise = smoothNoise(tick, 73);
  const load  = s.generatorLoad;
  const T_max = 1600;
  const temp  = clamp(
    s.generatorBaseTemp + (T_max - s.generatorBaseTemp) * logApproach(load) * (1 + 0.03 * noise),
    290, T_max);
  const output = clamp(s.generatorCapacity * load * (1 + 0.015 * noise), 0, s.generatorCapacity * 1.25);
  const eff    = clamp(100 * (1 - Math.pow(load - 0.7, 2) * 0.5) * (1 + 0.01 * noise), 40, 100);
  const status = temp > 1450 ? 'critical' : temp > 1200 ? 'warning'
               : s.generatorFuelLevel < 10 ? 'warning' : 'nominal';

  // Extended fields
  const powerFactor = clamp(0.92 + 0.06 * (1 - load) + 0.01 * smoothNoise(tick, 55), 0.7, 1.0);
  const voltage     = clamp(24000 * (1 + 0.005 * smoothNoise(tick, 61)), 22000, 26000);  // V
  const current     = clamp(output * 1000 / voltage * (1 + 0.01 * noise), 0, 80);         // A
  const rpm         = clamp(3600 * (0.85 + 0.15 * load) * (1 + 0.003 * noise), 2400, 3700);
  const coolingFlow = clamp(40 + 60 * load * (1 + 0.04 * smoothNoise(tick, 67)), 15, 120); // L/min
  const batteryReserve    = clamp(90 - 50 * (1 - s.generatorFuelLevel / 100) + 5 * noise, 0, 100);
  const harmonicDistortion = clamp(3 + 8 * (1 - eff / 100) + 2 * Math.abs(noise), 1, 20); // %

  return {
    temperature: temp, output, capacity: s.generatorCapacity, efficiency: eff,
    fuelLevel: s.generatorFuelLevel, status,
    voltage, current, powerFactor, rpm, coolingFlow, batteryReserve, harmonicDistortion,
  };
}

function buildDrive(s: SimulationState): DriveData {
  const now = Date.now();
  const isEvasion = now < s.driveEvasionEnd;
  const tick = s.tick;
  const noise = smoothNoise(tick, 19) * 0.5;

  // Extended fields
  const headingRad = s.driveHeading * Math.PI / 180;
  const positionX  = clamp(s.driveSpeed * Math.cos(headingRad) * tick / 2000, -9999, 9999);
  const positionY  = clamp(s.driveSpeed * Math.sin(headingRad) * tick / 2000, -9999, 9999);
  const positionZ  = clamp(smoothNoise(tick, 33) * s.driveSpeed * tick / 10000, -9999, 9999);
  const inertialDamperLoad = clamp(
    20 + 60 * (Math.abs(s.driveRoll) + Math.abs(s.drivePitch) + Math.abs(s.driveYaw)) / 45
    + (isEvasion ? 30 : 0), 0, 100);
  const navigationMode: 'manual' | 'autopilot' | 'emergency' = isEvasion ? 'emergency'
    : s.driveSpeed > 500 ? 'autopilot' : 'manual';
  const fuelConsumptionRate = clamp(s.driveSpeed * 0.0003 * (1 + 0.05 * noise), 0, 1.5); // kg/s
  const distanceTravelledKm = clamp(s.driveSpeed * tick / 3600, 0, 999999); // km

  return {
    speed: clamp(s.driveSpeed + noise, 0, 2000),
    acceleration: isEvasion ? -35 + smoothNoise(tick, 8) * 15 : smoothNoise(tick, 8) * 2,
    drift: clamp(s.driveDrift + noise * 0.1, -20, 20),
    roll:  clamp(s.driveRoll  + (isEvasion ? smoothNoise(tick, 31) * 2 : 0), -15, 15),
    pitch: clamp(s.drivePitch + (isEvasion ? smoothNoise(tick, 47) * 1.5 : 0), -10, 10),
    yaw:   clamp(s.driveYaw   + (isEvasion ? smoothNoise(tick, 61) * 3   : 0), -20, 20),
    heading: s.driveHeading,
    status: isEvasion ? 'emergency-evasion' : 'nominal',
    positionX, positionY, positionZ,
    inertialDamperLoad, navigationMode, fuelConsumptionRate, distanceTravelledKm,
  };
}

function buildShield(s: SimulationState): ShieldData {
  const tick  = s.tick;
  const noise = smoothNoise(tick, 91);
  const integ = s.shieldIntegrity;
  const power   = clamp(50 + 500 * Math.pow(1 - integ / 100, 2) * (1 + 0.05 * noise), 30, 600);
  const recharge = clamp(3 * Math.sqrt(Math.max(0, 1 - integ / 100)) * (1 + 0.1 * noise), 0, 6);
  const status = integ < 5 ? 'depleted' : integ < 100 ? 'charging' : 'nominal';

  // Extended fields — distribute integrity across faces with noise
  const faceSeeds = [1, 2, 3, 4];
  const sections = {
    fore:      clamp(integ * (1 + 0.18 * smoothNoise(tick, faceSeeds[0])), 0, 100),
    aft:       clamp(integ * (1 + 0.18 * smoothNoise(tick, faceSeeds[1])), 0, 100),
    port:      clamp(integ * (1 + 0.18 * smoothNoise(tick, faceSeeds[2])), 0, 100),
    starboard: clamp(integ * (1 + 0.18 * smoothNoise(tick, faceSeeds[3])), 0, 100),
  };
  const frequencyTHz = clamp(450 + 30 * smoothNoise(tick, 93), 380, 520);
  const capacitorCharge = clamp(integ * 0.9 + 10 * noise, 0, 100);
  const emitterHealth = faceSeeds.map((seed, i) =>
    clamp(85 + 15 * smoothNoise(tick, seed * 17 + i), 20, 100));
  const dtHit = (Date.now() - s.hullLastImpactTime) / 1000; // reuse hull impact time as proxy
  const lastHitSection = dtHit < 10
    ? (['fore', 'aft', 'port', 'starboard'] as const)[Math.floor(s.tick % 4)] : null;
  const totalDamageAbsorbedKJ = clamp((100 - integ) * 450 + tick * 0.5, 0, 200000);

  return {
    integrity: integ, powerConsumption: power, rechargeRate: recharge, status,
    sections, frequencyTHz, capacitorCharge, emitterHealth,
    lastHitSection, totalDamageAbsorbedKJ,
  };
}

function buildScanner(s: SimulationState): ScannerData {
  const tick  = s.tick;
  const noise = smoothNoise(tick, 55);
  const interferenceLevel  = clamp(5 + 15 * smoothNoise(tick, 57), 0, 40);
  const processingLoad     = clamp(20 + s.scannerObjects.length * 7 + 5 * noise, 5, 100);
  const sweepAngle         = clamp(120 + 60 * smoothNoise(tick, 59), 60, 240);
  const resolutionMode: 'passive' | 'active' | 'deep-scan' =
    s.scannerObjects.some(o => o.threat === 'critical' || o.threat === 'high') ? 'active'
    : tick % 120 < 20 ? 'deep-scan' : 'passive';
  const frequencyBand: 'low' | 'mid' | 'high' =
    resolutionMode === 'deep-scan' ? 'high' : resolutionMode === 'active' ? 'mid' : 'low';
  const totalTrackedSession = Math.floor(tick / 60) * 2 + s.scannerObjects.length;

  return {
    objects:   s.scannerObjects,
    scanRange: clamp(2000 * (1 + 0.04 * noise), 1200, 2200),
    status:    'nominal',
    resolutionMode, sweepAngle, interferenceLevel,
    processingLoad, frequencyBand, totalTrackedSession,
  };
}

function buildTargeting(s: SimulationState): TargetingData {
  const EMPTY: TargetingData = {
    targetId: null, targetName: null, targetType: null,
    lockStrength: 0, distance: 0, bearing: 0, solution: 'none', timeToImpact: null,
    targetVelocity: 0, targetAcceleration: 0, interceptBearing: 0,
    firingWindowSeconds: null, iffStatus: 'unknown', computationLoad: 5,
    sensorFusion: 0, weaponLinkStatus: 'linked',
  };
  if (!s.targetingTargetId) return EMPTY;
  const target = s.scannerObjects.find(o => o.id === s.targetingTargetId);
  if (!target) return EMPTY;

  const lockSecs    = (Date.now() - s.targetingLockStart) / 1000;
  const lockStrength = clamp(100 * (1 - Math.exp(-0.3 * lockSecs)), 0, 100);
  const tti          = target.velocity > 0 ? target.distance / target.velocity : null;
  const solution: import('../models/targeting.model').TargetingSolution =
    lockStrength < 15 ? 'acquiring' : lockStrength < 90 ? 'acquiring' : 'locked';

  // Extended fire-control fields
  const targetVelocity    = clamp(target.velocity * 1000 + 20 * Math.sin(s.tick * 0.1), 0, 5000); // m/s
  const targetAcceleration = clamp(5 * smoothNoise(s.tick, 41), -50, 50);
  const interceptBearing   = clamp(target.bearing + 8 * Math.sin(s.tick * 0.05), 0, 360) % 360;
  const firingWindowSeconds = solution === 'locked' && tti && tti < 120 ? clamp(tti * 0.3, 5, 60) : null;
  const iffStatus: 'friend' | 'foe' | 'unknown' | 'neutral' =
    target.type === 'meteor' || target.type === 'asteroid' ? 'foe' : 'unknown';
  const computationLoad = clamp(15 + lockStrength * 0.5 + 10 * smoothNoise(s.tick, 43), 5, 100);
  const sensorFusion    = clamp(lockStrength * 0.85 + 10 * smoothNoise(s.tick, 45), 0, 100);
  const weaponLinkStatus: 'linked' | 'degraded' | 'severed' = 'linked';

  return {
    targetId: target.id, targetName: target.name, targetType: target.type,
    lockStrength, distance: target.distance, bearing: target.bearing, solution,
    timeToImpact: tti,
    targetVelocity, targetAcceleration, interceptBearing, firingWindowSeconds,
    iffStatus, computationLoad, sensorFusion, weaponLinkStatus,
  };
}

function buildWeapon(s: SimulationState): WeaponData {
  const tick  = s.tick;
  const noise = smoothNoise(tick, 17);
  const dtFire   = (Date.now() - s.weaponLastFireTime) / 1000;
  const isFiring  = dtFire < 0.5;
  const isCooling = !isFiring && s.weaponTemperature > 500;
  const cooldown  = clamp(100 * (1 - Math.exp(-0.12 * dtFire)), 0, 100);
  const power = isFiring ? 900 + noise * 50 : isCooling ? 180 + noise * 20 : 20 * (1 + 0.1 * noise);
  const status: import('../models/weapon.model').WeaponStatus = isFiring ? 'firing'
    : isCooling ? 'cooling' : cooldown < 100 ? 'charging' : 'ready';

  // Extended fields
  const ammoReserve    = Math.max(0, 500 - s.weaponShotsFired * 3);
  const barrelWear     = clamp(s.weaponShotsFired * 0.15 + 2 * smoothNoise(tick, 21), 0, 100);
  const heatDissipation = clamp(isCooling ? 120 + 30 * noise : 15 + 5 * noise, 5, 200); // kW
  const safetyStatus: 'armed' | 'safe' | 'lockout' =
    ammoReserve === 0 ? 'lockout' : s.weaponShotsFired > 0 ? 'armed' : 'safe';
  const firingMode: 'single' | 'burst' | 'continuous' = isFiring ? 'burst' : 'single';
  const muzzleVelocity  = clamp(4500 * (1 - barrelWear / 200) + 50 * noise, 2000, 5000); // m/s
  const powerCellCharge = clamp(cooldown * 0.9 + 5 * noise, 0, 100);
  const lastFireTimestamp = s.weaponLastFireTime > 0 ? s.weaponLastFireTime : null;

  return {
    powerConsumption: clamp(power, 0, 1000),
    temperature: clamp(s.weaponTemperature + noise * 5, 290, 3500),
    cooldown, chargeLevel: cooldown, status,
    shotsFired: s.weaponShotsFired,
    ammoReserve, barrelWear, heatDissipation, safetyStatus, firingMode,
    muzzleVelocity, powerCellCharge, lastFireTimestamp,
  };
}

function buildComms(s: SimulationState): CommsData {
  const tick = s.tick;
  const channels: CommsChannel[] = CHANNEL_DEFS.map((ch, i) => {
    const seed = s.commsChannelSeeds[i] ?? 0.5;
    const sig  = clamp(
      75 + 20 * Math.sin(tick * 0.04 + seed * 10) + 8 * Math.sin(tick * 0.13 + seed * 5),
      0, 100);
    const msgIdx = Math.floor((tick / 20 + seed * 10)) % INCOMING_MSGS.length;
    return {
      ...ch, signalStrength: sig,
      lastMessage:     i < 2 ? INCOMING_MSGS[msgIdx] : undefined,
      lastMessageTime: i < 2 ? Date.now() - (tick % 30) * 1000 : undefined,
    };
  });
  const crew: CrewMember[] = CREW_DEFS.map((c, i) => ({
    ...c, status: CREW_STATUSES[i % CREW_STATUSES.length] as CrewStatus,
  }));

  // Extended fields
  const avgSig = channels.reduce((s, ch) => s + ch.signalStrength, 0) / channels.length;
  const broadcastRangeKm   = clamp(50000 * (avgSig / 100) * (1 + 0.05 * smoothNoise(tick, 71)), 5000, 80000);
  const messageQueueDepth  = Math.floor(Math.abs(smoothNoise(tick, 73)) * 8);
  const encryptionStatus: 'active' | 'negotiating' | 'plaintext' =
    channels.find(c => c.encrypted && c.active) ? 'active' : 'plaintext';
  const jamDetected        = smoothNoise(tick, 75) > 0.85;
  const packetLossPercent  = clamp(jamDetected ? 15 + 10 * smoothNoise(tick, 77) : 0.5 + smoothNoise(tick, 79), 0, 40);
  const latencyMs          = clamp(80 + 40 * smoothNoise(tick, 81), 40, 500);
  const relayStatus: 'direct' | 'relay-1' | 'relay-2' | 'no-signal' =
    avgSig > 60 ? 'direct' : avgSig > 35 ? 'relay-1' : avgSig > 15 ? 'relay-2' : 'no-signal';
  const antennaHealthPercent = clamp(95 + 5 * smoothNoise(tick, 83), 60, 100);

  return {
    channels, crew, transmitting: tick % 40 < 3,
    lastIncoming: INCOMING_MSGS[tick % INCOMING_MSGS.length],
    broadcastRangeKm, messageQueueDepth, encryptionStatus, jamDetected,
    packetLossPercent, latencyMs, relayStatus, antennaHealthPercent,
  };
}

function buildSyslog(s: SimulationState): SyslogData {
  const entries = s.syslogEntries.slice(0, 200);
  const total   = s.syslogEntries.length;
  const recent  = entries.slice(0, 30);
  const windowMs = 5 * 60 * 1000;
  const now      = Date.now();
  const recentEntries = entries.filter(e => now - e.timestamp < windowMs);
  const errorRatePerMin   = recentEntries.filter(e => e.level === 'error' || e.level === 'critical').length / 5;
  const warningRatePerMin = recentEntries.filter(e => e.level === 'warning').length / 5;
  const diskUsagePercent  = clamp(total / 500 * 100, 0, 100);
  const criticalUnacknowledged = entries.filter(e => e.level === 'critical').length;
  const categorySummary: Record<string, number> = {};
  for (const e of recent) {
    categorySummary[e.source] = (categorySummary[e.source] ?? 0) + 1;
  }
  const lastFlushTimestamp = now - (s.tick % 60) * 1000;

  return {
    entries, errorRatePerMin, warningRatePerMin, totalEntries: total,
    diskUsagePercent, criticalUnacknowledged, categorySummary, lastFlushTimestamp,
  };
}

function buildEngineer(s: SimulationState): EngineerData {
  const todos           = s.engineerTodos.filter(t => !t.resolved);
  const allCompleted    = s.engineerTodos.filter(t => t.resolved);
  const unresolvedCount = todos.length;
  const priorityBreakdown = {
    critical: todos.filter(t => t.moduleId === 'hull' || t.moduleId === 'shield').length,
    high:     todos.filter(t => t.moduleId === 'engine' || t.moduleId === 'weapon').length,
    medium:   todos.filter(t => t.moduleId === 'drive' || t.moduleId === 'generator').length,
    low:      todos.filter(t => !['hull','shield','engine','weapon','drive','generator'].includes(t.moduleId)).length,
  };
  const workloadCapacityPercent  = clamp(100 - unresolvedCount * 12, 0, 100);
  const completedCount           = allCompleted.length;
  const averageResolutionMs      = completedCount > 0 ? 45 * 60 * 1000 : 0; // ~45 min nominal
  const estimatedCompletionMs    = unresolvedCount > 0
    ? unresolvedCount * averageResolutionMs / Math.max(1, CREW_DEFS.length / 2) : null;
  const assignedEngineers = CREW_DEFS
    .filter((_, i) => i < Math.min(todos.length, 3))
    .map((c, i) => ({ id: c.id, name: c.name, currentTaskId: todos[i]?.id ?? '' }));

  return {
    todos, unresolvedCount, priorityBreakdown, estimatedCompletionMs,
    workloadCapacityPercent, completedCount, averageResolutionMs, assignedEngineers,
  };
}

// ── Interceptor ────────────────────────────────────────────────────────────

export const shipApiInterceptor: HttpInterceptorFn = (req, next) => {
  if (!req.url.startsWith('/api/')) return next(req);
  const sim = inject(SimulationService);
  const s   = sim.state;
  const module = req.url.slice(5);

  let body: unknown;
  switch (module) {
    case 'engine':    body = buildEngine(s);    break;
    case 'hull':      body = buildHull(s);      break;
    case 'generator': body = buildGenerator(s); break;
    case 'drive':     body = buildDrive(s);     break;
    case 'shield':    body = buildShield(s);    break;
    case 'scanner':   body = buildScanner(s);   break;
    case 'targeting': body = buildTargeting(s); break;
    case 'weapon':    body = buildWeapon(s);    break;
    case 'comms':     body = buildComms(s);     break;
    case 'syslog':    body = buildSyslog(s);    break;
    case 'engineer':  body = buildEngineer(s);  break;
    default:          return next(req);
  }
  return of(new HttpResponse({ status: 200, body, url: req.url }));
};
