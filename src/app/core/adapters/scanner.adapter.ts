import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { ScannedObject, ScannerData, ScannerSummary, ThreatLevel } from '../models/scanner.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class ScannerAdapter extends BaseAdapter<ScannerData, ScannerSummary> {
  protected readonly moduleId: ModuleId = 'scanner';
  protected readonly pollMs = 900;
  protected readonly apiUrl = '/api/scanner';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: ScannerData): void {
    // TODO [EX-07]
    const prioritized = this.prioritizeThreats(data.objects);
    const hasCritical = prioritized.some(o => o.threat === 'critical');
    const hasHigh     = prioritized.some(o => o.threat === 'high');
    const sev = hasCritical ? 'critical' : hasHigh ? 'warning' : 'info';
    const summary = this.mapResponse(data);
    this.emit('SCANNER_UPDATE', summary, sev);
  }

  /**
   * Enriches raw contact list with threat summary, closest approach, and scan statistics.
   */
  private mapResponse(data: ScannerData): ScannerSummary {
    const allLevels: ThreatLevel[] = ['none', 'low', 'medium', 'high', 'critical'];
    const threatSummary = Object.fromEntries(
      allLevels.map(lvl => [lvl, data.objects.filter(o => o.threat === lvl).length]),
    ) as Record<ThreatLevel, number>;

    const incoming = data.objects.filter(o => o.velocity > 0);
    const incomingCount = incoming.length;

    const closestApproach = incoming.length > 0
      ? (() => {
          const obj = incoming.reduce((a, b) => a.distance < b.distance ? a : b);
          return { name: obj.name, distance: obj.distance, etaSeconds: Math.round(obj.distance / obj.velocity) };
        })()
      : null;

    const scanCoverage = data.objects.length > 0
      ? Math.min(100, Math.round(data.objects.length / 10 * 100)) : 0;

    const averageClosingSpeed = incomingCount > 0
      ? Math.round(incoming.reduce((s, o) => s + o.velocity, 0) / incomingCount * 100) / 100
      : 0;

    return {
      ...data, threatSummary, closestApproach,
      incomingCount, scanCoverage, averageClosingSpeed,
    };
  }

  /**
   * Returns the contact list ordered by threat severity then by closing distance.
   * Highest-threat, nearest contacts appear first for priority targeting.
   */
  private prioritizeThreats(objects: ScannedObject[]): ScannedObject[] {
    return objects.sort(
      (a, b) =>
        this.threatScore(b) - this.threatScore(a) ||
        a.distance - b.distance,
    );
  }

  private threatScore(o: ScannedObject): number {
    return ({ critical: 4, high: 3, medium: 2, low: 1, none: 0 } as const)[o.threat] ?? 0;
  }
}
