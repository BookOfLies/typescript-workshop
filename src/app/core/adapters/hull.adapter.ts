import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { HullData, HullSummary } from '../models/hull.model';
import type { ModuleId } from '../models/event.model';

// TODO [EX-11]
@Injectable({ providedIn: 'root' })
export class HullAdapter extends BaseAdapter<HullData, HullSummary> {
  protected readonly moduleId: ModuleId = 'hull';
  protected readonly pollMs = 800;
  protected readonly apiUrl = '/api/hull';

  /** Cumulative record of every damage event seen this session. */
  private readonly damageLedger: string[] = [];
  private readonly FATIGUE_SCALE = 5; // impacts before full fatigue

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: HullData): void {
    // Register any damage IDs not yet in the fatigue ledger.
    for (const d of data.damages) {
      if (!this.damageLedger.includes(d.id)) {
        this.damageLedger.push(d.id);
      }
    }

    // Structural fatigue factor: each unrecovered impact reduces effective load tolerance.
    // Even after local repair the hull retains residual stress in the surrounding plates.
    const fatigue   = Math.min(this.damageLedger.length / this.FATIGUE_SCALE, 1.0);
    const effective = Math.round(data.integrity * (1 - fatigue * 0.35));

    const sev = effective < 20 || this.damageLedger.length > 3 ? 'critical'
              : effective < 50 || this.damageLedger.length > 1 ? 'error'
              : effective < 75                                  ? 'warning' : 'info';

    const summary = this.mapResponse({ ...data, integrity: effective });
    this.emit('HULL_UPDATE', summary, sev);
  }

  /**
   * Enriches raw hull telemetry with per-section analysis and risk scores.
   */
  private mapResponse(data: HullData): HullSummary {
    const effectiveIntegrity = data.integrity; // already adjusted by handleResponse above

    const criticalSections = data.sections
      .filter(s => s.integrity < 50)
      .map(s => s.label);

    const averageSectionIntegrity = data.sections.length > 0
      ? Math.round(data.sections.reduce((s, sec) => s + sec.integrity, 0) / data.sections.length)
      : effectiveIntegrity;

    const atmosphericRisk: HullSummary['atmosphericRisk'] =
      data.leakRate > 2   ? 'critical'
      : data.leakRate > 1 ? 'danger'
      : data.leakRate > 0.3 ? 'caution'
      : 'safe';

    const repairUrgency = Math.min(100,
      (100 - effectiveIntegrity) * 0.7
      + data.damages.length * 8
      + (atmosphericRisk === 'critical' ? 30 : atmosphericRisk === 'danger' ? 15 : 0),
    );

    return {
      ...data, effectiveIntegrity, criticalSections,
      averageSectionIntegrity, atmosphericRisk,
      repairUrgency: Math.round(repairUrgency),
    };
  }
}
