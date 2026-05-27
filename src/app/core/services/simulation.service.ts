import { Injectable } from '@angular/core';
import { BehaviorSubject, interval } from 'rxjs';
import { PersistenceService } from './persistence.service';
import {
  SimulationState,
  defaultSimulationState,
  EngineerTodo,
} from '../models/simulation.model';
import { HullDamage, DamageSeverity } from '../models/hull.model';
import { ScannedObject, ThreatLevel } from '../models/scanner.model';
import { SyslogEntry } from '../models/syslog.model';
import type { ModuleId, Severity } from '../models/event.model';
import { expDecay, smoothNoise, clamp } from './ship-math';

let _oidSeq = 0;
const uid = () => `obj-${Date.now()}-${++_oidSeq}`;
const eid = () => crypto.randomUUID();

const OBJECT_NAMES: Record<string, string[]> = {
  meteor:   ['Impactor', 'Bolide', 'Fireball', 'Chondrite'],
  asteroid: ['Pallas', 'Vesta', 'Eros', 'Davida', 'Hygiea'],
  debris:   ['Junk-Cluster', 'Debris-Field', 'Fragment-Pack'],
  ship:     ['UES Endurance', 'UES Reliant', 'SS Venture', 'MCS Orion'],
  station:  ['Waypoint-7', 'Relay Station Zeta'],
};

function randomName(type: string, seq: number): string {
  const pool = OBJECT_NAMES[type] ?? ['Unknown'];
  return `${pool[seq % pool.length]}-${(seq % 100).toString().padStart(3, '0')}`;
}

const DAMAGE_DESCRIPTIONS: Record<DamageSeverity, string[]> = {
  minor:    ['Micro-fracture in outer plating', 'Paint ablation', 'Sensor scratch'],
  moderate: ['Hull panel deformation', 'Secondary shielding breached', 'Coolant line stress'],
  severe:   ['Structural breach – compartment', 'Primary hull layer puncture', 'Pressure seal compromised'],
  critical: ['Major structural failure', 'Emergency bulkhead activated', 'Hull integrity critical'],
};

const HULL_SECTIONS = [
  'Section 1-A', 'Section 2-B', 'Section 3-C', 'Section 4-B',
  'Section 5-D', 'Section 6-A', 'Ventral Plate', 'Dorsal Spine',
  'Port Flank',  'Starboard Flank', 'Bow Section', 'Stern Section',
];

@Injectable({ providedIn: 'root' })
export class SimulationService {
  private _state: SimulationState;
  private stateSubject: BehaviorSubject<SimulationState>;
  readonly state$ = new BehaviorSubject<SimulationState>(null as unknown as SimulationState);

  private _objectSeq = 0;
  private _dying = false;

  constructor(private persistence: PersistenceService) {
    this._state = this.persistence.loadState();
    this.stateSubject = this.state$;
    this.stateSubject.next(this._state);
    interval(1000).subscribe(() => this.tick());
  }

  get state(): SimulationState { return this._state; }

  reportStaleness(moduleId: ModuleId): void {
    const name = moduleId.charAt(0).toUpperCase() + moduleId.slice(1);
    this.addTodo(this._state, moduleId, `${name} module offline — no data received for 30 s`);
    this.persistence.saveState(this._state);
    this.stateSubject.next(this._state);
  }

  resolveEngineerTodo(id: string): void {
    this._state = {
      ...this._state,
      engineerTodos: this._state.engineerTodos.map(t =>
        t.id === id ? { ...t, resolved: true } : t
      ),
    };
    this.persistence.saveState(this._state);
    this.stateSubject.next(this._state);
  }

  private tick(): void {
    if (this._dying) return;
    const s: SimulationState = JSON.parse(JSON.stringify(this._state)); // deep clone
    const now = Date.now();
    s.tick++;

    // ── Engine throttle ──────────────────────────────────────
    const targetThrottle = 55 + 20 * Math.sin(s.tick * 0.02) + 5 * Math.sin(s.tick * 0.07 + 1);
    s.engineThrottle = expDecay(s.engineThrottle, targetThrottle, 0.08);

    // ── Generator ────────────────────────────────────────────
    const throttleFrac = s.engineThrottle / 100;
    const enginePow = s.engineThrusterSeeds.reduce(
      (sum, seed) => sum + seed.basePower * Math.pow(throttleFrac, 2), 0);
    const shieldPow  = 50 + 500 * Math.pow(1 - s.shieldIntegrity / 100, 2);
    const weaponPow  = (now - s.weaponLastFireTime) < 3000 ? 300 : 25;
    const totalDemand = enginePow + shieldPow + weaponPow + 350;
    s.generatorLoad = clamp(totalDemand / s.generatorCapacity, 0, 1.3);
    s.generatorFuelLevel = clamp(s.generatorFuelLevel - 0.0005 * s.generatorLoad, 0, 100);
    if (s.generatorFuelLevel <= 0) {
      this.addLog(s, 'generator', 'critical', 'Fuel reserves depleted — reactor shutting down');
      this.addTodo(s, 'generator', 'Reactor offline: fuel depleted');
    }

    // ── Drive ────────────────────────────────────────────────
    if (now < s.driveEvasionEnd) {
      // Stay in evasion mode
      s.driveRoll  += (Math.random() - 0.5) * 0.4;
      s.drivePitch += (Math.random() - 0.5) * 0.3;
      s.driveYaw   += (Math.random() - 0.5) * 0.5;
    } else {
      if (s.driveEvasionEnd > 0) s.driveEvasionEnd = 0;
      const targetSpeed = 200 + 80 * Math.sin(s.tick * 0.01);
      s.driveSpeed  = expDecay(s.driveSpeed, targetSpeed, 0.03);
      s.driveDrift  = s.driveDrift * 0.97 + (Math.random() - 0.5) * 0.12;
      s.driveRoll   = 0.85 * s.driveRoll  + 0.15 * 0.25 * Math.sin(s.tick * 0.07);
      s.drivePitch  = 0.85 * s.drivePitch + 0.15 * 0.25 * Math.sin(s.tick * 0.09 + 1);
      s.driveYaw    = 0.85 * s.driveYaw   + 0.15 * 0.20 * Math.sin(s.tick * 0.05 + 2);
    }
    s.driveHeading = (s.driveHeading + s.driveYaw * 0.1 + 360) % 360;

    // ── Shield recharge ──────────────────────────────────────
    if (s.shieldIntegrity < 100) {
      const rate = 2 * Math.sqrt(Math.max(0, 1 - s.shieldIntegrity / 100));
      s.shieldIntegrity = clamp(s.shieldIntegrity + rate, 0, 100);
    }

    // ── Weapon cooling ───────────────────────────────────────
    if (s.weaponTemperature > 320) {
      s.weaponTemperature = 310 + (s.weaponTemperature - 310) * Math.exp(-0.07);
    }

    // ── Scanner: spawn ───────────────────────────────────────
    if (s.scannerObjects.length < 10 && Math.random() < 0.14) {
      s.scannerObjects.push(this.spawnObject());
      s.scannerLastSpawnTime = now;
    }

    // ── Scanner: move & recompute threat ─────────────────────
    s.scannerObjects = s.scannerObjects
      .map(o => ({ ...o, distance: Math.max(0, o.distance - o.velocity) }))
      .filter(o => o.distance > 0.5)
      .map(o => ({ ...o, threat: this.computeThreat(o) }));

    // ── Meteor threat handling ────────────────────────────────
    const critMeteors = s.scannerObjects.filter(
      o => o.type === 'meteor' && o.distance < 50 && o.threat === 'critical');

    for (const m of critMeteors) {
      const weaponReady = (now - s.weaponLastFireTime) > 3500 && s.weaponTemperature < 900;
      if (weaponReady) {
        s.weaponLastFireTime  = now;
        s.weaponTemperature   = 2700 + Math.random() * 400;
        s.weaponShotsFired++;
        s.scannerObjects = s.scannerObjects.filter(o => o.id !== m.id);
        if (s.targetingTargetId === m.id) s.targetingTargetId = null;
        this.addLog(s, 'weapon', 'warning',
          `METEOR INTERCEPT — ${m.name} destroyed at ${m.distance.toFixed(0)} km`);
      } else {
        s.driveEvasionEnd = now + 8000;
        s.driveYaw   = (Math.random() > 0.5 ? 1 : -1) * (6 + Math.random() * 4);
        s.drivePitch = (Math.random() - 0.5) * 8;
        s.driveRoll  = (Math.random() - 0.5) * 5;
        s.scannerObjects = s.scannerObjects.filter(o => o.id !== m.id);
        if (s.targetingTargetId === m.id) s.targetingTargetId = null;
        this.addLog(s, 'drive', 'warning',
          `EVASIVE MANEUVER — avoiding ${m.name} at ${m.distance.toFixed(0)} km`);
      }
    }

    // ── Meteor collision (unevaded, distance ~0) ──────────────
    const collisions = s.scannerObjects.filter(
      o => o.type === 'meteor' && o.distance < 1);
    for (const m of collisions) {
      const dmgPct = m.size === 'large' ? 18 : m.size === 'medium' ? 10 : 5;
      s.hullIntegrity = clamp(s.hullIntegrity - dmgPct, 0, 100);
      s.hullLastImpactTime = now;
      s.shieldIntegrity = clamp(s.shieldIntegrity - dmgPct * 1.5, 0, 100);
      const sev: DamageSeverity = m.size === 'large' ? 'severe' : m.size === 'medium' ? 'moderate' : 'minor';
      const descPool = DAMAGE_DESCRIPTIONS[sev];
      const damage: HullDamage = {
        id: eid(),
        location: HULL_SECTIONS[Math.floor(Math.random() * HULL_SECTIONS.length)],
        severity: sev,
        description: descPool[Math.floor(Math.random() * descPool.length)],
        status: 'reported',
        reportedAt: now,
      };
      s.hullDamages.push(damage);
      s.scannerObjects = s.scannerObjects.filter(o => o.id !== m.id);
      this.addLog(s, 'hull', 'error',
        `IMPACT — ${m.name} struck hull. Integrity now ${s.hullIntegrity.toFixed(0)}%`);
      this.addTodo(s, 'hull', `Hull damage: ${damage.description} at ${damage.location}`);
    }

    // ── Targeting: auto-acquire ───────────────────────────────
    const topTarget = [...s.scannerObjects]
      .sort((a, b) => this.threatVal(b.threat) - this.threatVal(a.threat))[0];
    if (topTarget && this.threatVal(topTarget.threat) > 0) {
      if (s.targetingTargetId !== topTarget.id) {
        s.targetingTargetId  = topTarget.id;
        s.targetingLockStart = now;
      }
    } else {
      s.targetingTargetId = null;
    }

    // ── Damage progression ────────────────────────────────────
    s.hullDamages = s.hullDamages.map(d => {
      if (d.status === 'reported'  && !d.scheduledAt  && (now - d.reportedAt)   > 45_000)
        return { ...d, status: 'scheduled'  as const, scheduledAt:  now };
      if (d.status === 'scheduled' && d.scheduledAt   && (now - d.scheduledAt)  > 90_000)
        return { ...d, status: 'repairing'  as const, repairingAt:  now };
      if (d.status === 'repairing' && d.repairingAt   && (now - d.repairingAt)  > 120_000) {
        this.addLog(s, 'hull', 'info', `Repair complete: ${d.description} at ${d.location}`);
        return { ...d, status: 'fixed'      as const, fixedAt:      now };
      }
      return d;
    });

    // Remove fixed damages older than 10 s
    s.hullDamages = s.hullDamages.filter(
      d => !(d.status === 'fixed' && d.fixedAt && (now - d.fixedAt) > 10_000));

    // ── Engine overtemp warning ───────────────────────────────
    const hotThrusters = s.engineThrusterSeeds.filter(
      seed => seed.baseTemp * (1 + 0.4 * Math.pow(s.engineThrottle / 100, 1.5)) > 1350);
    if (hotThrusters.length > 0 && s.tick % 30 === 0) {
      this.addLog(s, 'engine', 'warning',
        `${hotThrusters.length} thruster(s) above thermal threshold`);
      this.addTodo(s, 'engine', `Thruster overtemp: ${hotThrusters.length} unit(s) need inspection`);
    }

    // ── Death check ───────────────────────────────────────────
    if (s.hullIntegrity <= 0) {
      this.addLog(s, 'hull', 'critical',
        `CATASTROPHIC HULL FAILURE — ALL HANDS BRACE FOR IMPACT`);
      s.deathCount++;
      const saved = { deathCount: s.deathCount, log: s.syslogEntries.slice(0, 100) };
      this._dying = true;
      this._state = s;
      this.persistence.saveState(s);
      this.stateSubject.next(s);
      setTimeout(() => {
        const fresh = defaultSimulationState();
        fresh.deathCount = saved.deathCount;
        fresh.syslogEntries = saved.log;
        fresh.syslogEntries.unshift({
          id: eid(), timestamp: now, level: 'critical', source: 'hull',
          message: `──── SIMULATION RESTARTED (death #${saved.deathCount}) ────`,
        });
        this._state = fresh;
        this.persistence.saveState(fresh);
        this.stateSubject.next(fresh);
        this._dying = false;
      }, 3000);
      return;
    }

    this._state = s;
    this.persistence.saveState(s);
    this.stateSubject.next(s);
  }

  // ── Helpers ───────────────────────────────────────────────

  private spawnObject(): ScannedObject {
    const types = ['meteor', 'meteor', 'asteroid', 'asteroid', 'debris', 'ship'] as const;
    const type = types[Math.floor(Math.random() * types.length)];
    const sizes = ['small', 'medium', 'large'] as const;
    const size = sizes[Math.floor(Math.random() * sizes.length)];
    const velocity = type === 'meteor'
      ? 8 + Math.random() * 40          // fast, 8–48 km/s
      : type === 'ship' ? 0.5 + Math.random() * 3
      : 0.1 + Math.random() * 2;
    const distance = 800 + Math.random() * 1200;
    const seq = ++this._objectSeq;
    return {
      id: uid(),
      type,
      name: randomName(type, seq),
      distance,
      velocity,
      bearing: Math.random() * 360,
      size,
      threat: 'none',
    };
  }

  private computeThreat(o: ScannedObject): ThreatLevel {
    if (o.type === 'meteor') {
      if (o.distance < 50)  return 'critical';
      if (o.distance < 150) return 'high';
      if (o.distance < 400) return 'medium';
      if (o.distance < 800) return 'low';
    } else {
      if (o.distance < 30)  return 'medium';
      if (o.distance < 100) return 'low';
    }
    return 'none';
  }

  private threatVal(t: ThreatLevel): number {
    return { none: 0, low: 1, medium: 2, high: 3, critical: 4 }[t];
  }

  private addLog(
    s: SimulationState, source: ModuleId, level: Severity, message: string,
  ): void {
    s.syslogEntries.unshift({
      id: eid(), timestamp: Date.now(), level, source, message,
    });
    if (s.syslogEntries.length > 500) s.syslogEntries.length = 500;
  }

  private addTodo(s: SimulationState, moduleId: ModuleId, description: string): void {
    const existing = s.engineerTodos.find(
      t => !t.resolved && t.moduleId === moduleId && t.description === description);
    if (existing) return;
    const todo: EngineerTodo = {
      id: eid(),
      moduleId,
      moduleName: moduleId.charAt(0).toUpperCase() + moduleId.slice(1),
      description,
      errorTime: Date.now(),
      resolved: false,
    };
    s.engineerTodos.unshift(todo);
    if (s.engineerTodos.length > 100) s.engineerTodos.length = 100;
  }
}
