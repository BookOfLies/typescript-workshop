import { Component, OnDestroy, OnInit, signal, effect, computed, Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CommonModule, DatePipe, UpperCasePipe } from '@angular/common';
import { Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { CoreEventLogService } from '../../core/services/core-event-log.service';
import { SimulationService } from '../../core/services/simulation.service';
import { ModuleId, CoreEvent } from '../../core/models/event.model';

export interface ModuleSummary {
  id: ModuleId;
  label: string;
  icon: string;
  connected: boolean;
  healthy: boolean;
  errorCount: number;
  lastUpdate: number;
  keyMetrics: string[];
}

const MODULE_DEFS: Pick<ModuleSummary, 'id' | 'label' | 'icon'>[] = [
  { id: 'engine',    label: 'Engine',          icon: '🚀' },
  { id: 'hull',      label: 'Hull',            icon: '💚' },
  { id: 'generator', label: 'Generator',       icon: '⚡' },
  { id: 'drive',     label: 'Drive',           icon: '🧭' },
  { id: 'shield',    label: 'Shield',          icon: '🛡️' },
  { id: 'scanner',   label: 'Scanner',         icon: '🔍' },
  { id: 'targeting', label: 'Targeting',       icon: '🎯' },
  { id: 'weapon',    label: 'Weapon System',   icon: '⚔️' },
  { id: 'comms',     label: 'Comms',           icon: '📡' },
  { id: 'syslog',    label: 'System Log',      icon: '⚙️' },
  { id: 'engineer',  label: 'Engineer Todos',  icon: '🔧' },
];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, DatePipe, UpperCasePipe],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit, OnDestroy {
  modules: ModuleSummary[] = MODULE_DEFS.map(d => ({
    ...d,
    connected: false,
    healthy: true,
    errorCount: 0,
    lastUpdate: 0,
    keyMetrics: [],
  }));

  shipName = '';
  deathCount = 0;
  currentTime = new Date();

  // TODO [EX-09]
  readonly criticalCount = signal(0);

  // Reactive count of open engineer issues — derived from the simulation state signal.
  // Declared here; initialised in constructor once injection is available.
  readonly openIssueCount: Signal<number>;

  private subs = new Subscription();
  private clockTimer: ReturnType<typeof setInterval> | null = null;
  private staleTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private eventLog: CoreEventLogService,
    private sim: SimulationService,
    private router: Router,
  ) {
    // openIssueCount works correctly: simState is produced by toSignal() so effect/computed
    // tracks it and re-evaluates on every simulation tick.
    const simState = toSignal(this.sim.state$);
    this.openIssueCount = computed(() => {
      const s = simState();
      return s ? s.engineerTodos.filter(t => !t.resolved).length : 0;
    });

    effect(() => {
      this.criticalCount.set(this.modules.filter(m => !m.healthy).length);
    });
  }

  ngOnInit(): void {
    this.clockTimer = setInterval(() => (this.currentTime = new Date()), 1000);

    this.subs.add(
      this.sim.state$.subscribe(s => {
        if (!s) return;
        this.shipName  = s.shipName;
        this.deathCount = s.deathCount;
      }),
    );

    this.subs.add(
      this.eventLog.all$.subscribe(event => this.applyEvent(event)),
    );

    const snap = this.eventLog.snapshot();
    const latest: Record<string, CoreEvent> = {};
    for (const e of snap) latest[e.module] = e;
    for (const e of Object.values(latest)) this.applyEvent(e);

    this.staleTimer = setInterval(() => this.checkStale(), 5000);
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
    if (this.clockTimer) clearInterval(this.clockTimer);
    if (this.staleTimer) clearInterval(this.staleTimer);
  }

  openModule(id: ModuleId): void {
    this.router.navigate(['/module', id]);
  }

  resetAllErrors(): void {
    this.modules = this.modules.map(m => ({ ...m, errorCount: 0, healthy: true }));
  }

  private checkStale(): void {
    const now = Date.now();
    this.modules = this.modules.map(m => {
      if (m.connected && m.lastUpdate > 0 && now - m.lastUpdate > 30_000) {
        this.sim.reportStaleness(m.id);
        return { ...m, connected: false };
      }
      return m;
    });
  }

  private applyEvent(event: CoreEvent): void {
    const idx = this.modules.findIndex(m => m.id === event.module);
    if (idx === -1) return;
    const m = { ...this.modules[idx] };
    m.connected  = true;
    m.lastUpdate = event.timestamp;
    if (event.severity === 'error' || event.severity === 'critical') {
      m.errorCount++;
      m.healthy = false;
    } else if (event.severity === 'info') {
      m.healthy = true;
    }
    m.keyMetrics = this.extractMetrics(event);
    this.modules = [
      ...this.modules.slice(0, idx),
      m,
      ...this.modules.slice(idx + 1),
    ];
  }

  private extractMetrics(e: CoreEvent): string[] {
    const d = e.data as Record<string, unknown>;
    switch (e.module) {
      case 'engine':
        return [
          `Throttle: ${(+(d['throttle'] ?? 0)).toFixed(0)}%`,
          `Power: ${(+(d['totalPowerConsumption'] ?? 0)).toFixed(0)} kW`,
          `Thrust: ${(+(d['estimatedThrustKN'] ?? 0)).toFixed(0)} kN`,
          `Thermal: ${(+(d['thermalIndex'] ?? 0)).toFixed(0)}/100`,
        ];
      case 'hull':
        return [
          `Integrity: ${(+(d['effectiveIntegrity'] ?? d['integrity'] ?? 0)).toFixed(0)}%`,
          `Pressure: ${((+(d['pressure'] ?? 0)) / 1000).toFixed(1)} kPa`,
          `Leak: ${(+(d['leakRate'] ?? 0)).toFixed(2)} Pa/s`,
          `Sections: ${((d['criticalSections'] as string[]) ?? []).length} critical`,
        ];
      case 'generator':
        return [
          `Output: ${(+(d['output'] ?? 0)).toFixed(0)} kW`,
          `Fuel: ${(+(d['fuelLevel'] ?? 0)).toFixed(0)}%`,
          `Load: ${((+(d['loadFraction'] ?? 0)) * 100).toFixed(0)}%`,
          `Health: ${String(d['overallHealth'] ?? '-')}`,
        ];
      case 'drive':
        return [
          `Speed: ${(+(d['speed'] ?? 0)).toFixed(0)} m/s`,
          `Stability: ${(+(d['stabilityIndex'] ?? 0)).toFixed(0)}/100`,
          `Drift: ${(+(d['driftSeverity'] ?? 'none'))}`,
          `Mode: ${String(d['navigationMode'] ?? '-')}`,
        ];
      case 'shield':
        return [
          `Integrity: ${(+(d['integrity'] ?? 0)).toFixed(0)}%`,
          `Capacity: ${(+(d['effectiveCapacity'] ?? 0)).toFixed(0)}%`,
          `Frequency: ${(+(d['frequencyTHz'] ?? 0)).toFixed(0)} THz`,
          `Emitters ↓: ${+(d['emittersDegraded'] ?? 0)}`,
        ];
      case 'scanner':
        return [
          `Objects: ${((d['objects'] as unknown[]) ?? []).length}`,
          `Incoming: ${+(d['incomingCount'] ?? 0)}`,
          `Mode: ${String(d['resolutionMode'] ?? '-')}`,
          `Interference: ${(+(d['interferenceLevel'] ?? 0)).toFixed(0)}%`,
        ];
      case 'targeting':
        return [
          d['targetName'] ? `Target: ${d['targetName']}` : 'No target',
          `Lock: ${(+(d['lockStrength'] ?? 0)).toFixed(0)}%`,
          `Quality: ${String(d['lockQuality'] ?? '-')}`,
          `IFF: ${String(d['iffStatus'] ?? '-')}`,
        ];
      case 'weapon':
        return [
          `Status: ${String(d['status'] ?? '-')}`,
          `Temp: ${(+(d['temperature'] ?? 0)).toFixed(0)} K`,
          `Ammo: ${+(d['ammoReserve'] ?? 0)}`,
          `Risk: ${String(d['overheatRisk'] ?? '-')}`,
        ];
      case 'comms':
        return [
          `${+(d['activeChannelCount'] ?? 0)} channels active`,
          `Signal: ${(+(d['averageSignalStrength'] ?? 0)).toFixed(0)}%`,
          `Grade: ${String(d['communicationsGrade'] ?? '-')}`,
          `Crew on duty: ${+(d['onDutyCrewCount'] ?? 0)}`,
        ];
      case 'syslog':
        return [
          `Entries: ${+(d['totalEntries'] ?? ((d['entries'] as unknown[]) ?? []).length)}`,
          `Errors/min: ${(+(d['errorRatePerMin'] ?? 0)).toFixed(1)}`,
          `Health: ${String(d['logHealth'] ?? '-')}`,
          `Disk: ${(+(d['diskUsagePercent'] ?? 0)).toFixed(0)}%`,
        ];
      case 'engineer':
        return [
          `Open: ${+(d['unresolvedCount'] ?? 0)} issues`,
          `Urgent: ${+(d['urgentCount'] ?? 0)}`,
          `Risk: ${String(d['backlogRisk'] ?? '-')}`,
          d['etaFormatted'] ? `ETA: ${String(d['etaFormatted'])}` : 'ETA: n/a',
        ];
      default:
        return [];
    }
  }
}
