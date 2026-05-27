import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { EngineerData, EngineerSummary } from '../models/engineer.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class EngineerAdapter extends BaseAdapter<EngineerData, EngineerSummary> {
  protected readonly moduleId: ModuleId = 'engineer';
  protected readonly pollMs = 2000;
  protected readonly apiUrl = '/api/engineer';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: EngineerData): void {
    const sev = data.unresolvedCount > 0 ? 'warning' : 'info';
    const summary = this.mapResponse(data);
    this.emit('ENGINEER_UPDATE', summary, sev);
  }

  /**
   * Enriches raw engineer data with backlog risk assessment and team metrics.
   */
  private mapResponse(data: EngineerData): EngineerSummary {
    const urgentCount = data.priorityBreakdown.critical + data.priorityBreakdown.high;

    const backlogRisk: EngineerSummary['backlogRisk'] =
      urgentCount > 5                           ? 'critical'
      : urgentCount > 3 || data.unresolvedCount > 8 ? 'high'
      : urgentCount > 1 || data.unresolvedCount > 4 ? 'moderate'
      : data.unresolvedCount > 0                    ? 'low'
      : 'none';

    const teamEfficiency = Math.round(Math.min(100,
      data.workloadCapacityPercent * 0.6
      + (data.averageResolutionMs > 0 ? Math.min(40, 40 / (data.averageResolutionMs / (30 * 60 * 1000))) : 0),
    ));

    let etaFormatted: string | null = null;
    if (data.estimatedCompletionMs !== null) {
      const mins = Math.round(data.estimatedCompletionMs / 60000);
      etaFormatted = mins < 60 ? `${mins} min` : `${Math.round(mins / 60 * 10) / 10} hr`;
    }

    return { ...data, urgentCount, backlogRisk, teamEfficiency, etaFormatted };
  }
}
