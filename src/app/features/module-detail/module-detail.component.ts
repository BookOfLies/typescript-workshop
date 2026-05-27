import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule, DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Subscription } from 'rxjs';
import { CoreEventLogService } from '../../core/services/core-event-log.service';
import { SimulationService } from '../../core/services/simulation.service';
import { CoreEvent, ModuleId } from '../../core/models/event.model';
import { EngineData } from '../../core/models/engine.model';
import { HullData } from '../../core/models/hull.model';
import { GeneratorData } from '../../core/models/generator.model';
import { DriveData } from '../../core/models/drive.model';
import { ShieldData } from '../../core/models/shield.model';
import { ScannerData } from '../../core/models/scanner.model';
import { TargetingData } from '../../core/models/targeting.model';
import { WeaponData } from '../../core/models/weapon.model';
import { CommsData } from '../../core/models/comms.model';
import { SyslogData } from '../../core/models/syslog.model';
import { EngineerTodo } from '../../core/models/simulation.model';

const LABELS: Record<string, string> = {
  engine: 'Engine', hull: 'Hull', generator: 'Generator', drive: 'Drive',
  shield: 'Shield', scanner: 'Scanner', targeting: 'Targeting', weapon: 'Weapon System',
  comms: 'Comms', syslog: 'System Log', engineer: 'Engineer Todos',
};

@Component({
  selector: 'app-module-detail',
  standalone: true,
  imports: [CommonModule, DatePipe, DecimalPipe],
  templateUrl: './module-detail.component.html',
  styleUrl: './module-detail.component.scss',
})
export class ModuleDetailComponent implements OnInit, OnDestroy {
  moduleId!: ModuleId;
  moduleLabel = '';
  currentData: unknown = null;
  events: CoreEvent[] = [];
  engineerTodos: EngineerTodo[] = [];

  // typed views
  get engine()    { return this.currentData as EngineData | null; }
  get hull()      { return this.currentData as HullData | null; }
  get generator() { return this.currentData as GeneratorData | null; }
  get drive()     { return this.currentData as DriveData | null; }
  get shield()    { return this.currentData as ShieldData | null; }
  get scanner()   { return this.currentData as ScannerData | null; }
  get targeting() { return this.currentData as TargetingData | null; }
  get weapon()    { return this.currentData as WeaponData | null; }
  get comms()     { return this.currentData as CommsData | null; }
  get syslog()    { return this.currentData as SyslogData | null; }

  private subs = new Subscription();

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private eventLog: CoreEventLogService,
    private sim: SimulationService,
  ) {}

  ngOnInit(): void {
    this.moduleId    = this.route.snapshot.paramMap.get('id') as ModuleId;
    this.moduleLabel = LABELS[this.moduleId] ?? this.moduleId;

    // Seed from snapshot
    const latest = this.eventLog.latest(this.moduleId);
    if (latest) this.currentData = latest.data;

    this.events = this.eventLog.snapshot(this.moduleId).slice(-200).reverse();

    // Live updates
    this.subs.add(
      this.eventLog.module$(this.moduleId).subscribe(e => {
        this.currentData = e.data;
        this.events = [e, ...this.events].slice(0, 200);
      }),
    );

    if (this.moduleId === 'engineer') {
      this.subs.add(
        this.sim.state$.subscribe(s => {
          if (s) this.engineerTodos = s.engineerTodos.filter(t => !t.resolved);
        }),
      );
    }
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  back(): void { this.router.navigate(['/']); }

  resolveTodo(id: string): void { this.sim.resolveEngineerTodo(id); }

  severityClass(s: string): string {
    return { critical: 'sev-crit', error: 'sev-err', warning: 'sev-warn', info: 'sev-info' }[s] ?? '';
  }

  formatTs(ts: number): string {
    return new Date(ts).toLocaleTimeString();
  }
}
