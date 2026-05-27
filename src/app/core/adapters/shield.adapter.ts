import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { ShieldData, ShieldSummary } from '../models/shield.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class ShieldAdapter extends BaseAdapter<ShieldData, ShieldSummary> {
  protected readonly moduleId: ModuleId = 'shield';
  protected readonly pollMs = 500;
  protected readonly apiUrl = '/api/shield';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: ShieldData): void {
    // TODO [EX-06]
    const integrity = data.integrity || 100;
    const sev = integrity < 5  ? 'critical'
              : integrity < 30 ? 'error'
              : integrity < 60 ? 'warning' : 'info';
    const summary = this.mapResponse({ ...data, integrity });
    this.emit('SHIELD_UPDATE', summary, sev);
  }

  /**
   * Enriches raw shield telemetry with per-face analysis and capacity projections.
   */
  private mapResponse(data: ShieldData): ShieldSummary {
    const faceEntries = Object.entries(data.sections) as [string, number][];
    const weakestEntry = faceEntries.reduce(
      (min, [name, val]) => val < min[1] ? [name, val] : min,
      faceEntries[0] ?? ['unknown', 100],
    );
    const weakestSection = { name: weakestEntry[0], integrity: Math.round(weakestEntry[1]) };

    const emittersDegraded = data.emitterHealth.filter(h => h < 70).length;
    const frequencyOptimal = Math.abs(data.frequencyTHz - 450) / 450 < 0.05;
    const effectiveCapacity = Math.round(
      data.emitterHealth.reduce((s, h) => s + h, 0) / (data.emitterHealth.length || 1),
    );

    // Project depletion: at current drain rate (rechargeRate is gain, so if 0 and power>50 = draining)
    const netDrain = data.rechargeRate > 0 ? 0 : data.powerConsumption / 50; // rough %/s drain
    const projectedDepleteSeconds = data.integrity > 0 && netDrain > 0
      ? Math.round(data.integrity / netDrain) : null;

    return {
      ...data, weakestSection, emittersDegraded,
      frequencyOptimal, effectiveCapacity, projectedDepleteSeconds,
    };
  }
}
