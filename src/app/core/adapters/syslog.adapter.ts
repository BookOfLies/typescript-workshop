import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { SyslogData, SyslogSummary } from '../models/syslog.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class SyslogAdapter extends BaseAdapter<SyslogData, SyslogSummary> {
  protected readonly moduleId: ModuleId = 'syslog';
  protected readonly pollMs = 1500;
  protected readonly apiUrl = '/api/syslog';

  /**
   * Maximum number of entries processed in a single batch.
   * Larger batches are deferred to prevent the event bus from being
   * flooded during high-activity periods (e.g. combat, hull failures).
   */
  private static readonly BATCH_LIMIT = 10;

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: SyslogData): void {
    // TODO [EX-10]
    this.processEntries(data);
  }

  private async processEntries(data: SyslogData): Promise<void> {
    await this.checkBatchSize(data);
    const hasError = data.entries.some(e => e.level === 'error' || e.level === 'critical');
    const summary = this.mapResponse(data);
    this.emit('SYSLOG_UPDATE', summary, hasError ? 'error' : 'info');
  }

  /**
   * Enriches raw log data with health diagnostics and source analysis.
   */
  private mapResponse(data: SyslogData): SyslogSummary {
    const sources = Object.entries(data.categorySummary);
    const mostActiveSource = sources.length > 0
      ? sources.reduce((a, b) => b[1] > a[1] ? b : a)[0]
      : null;

    const recentErrorCount = data.entries
      .slice(0, 5)
      .filter(e => e.level === 'error' || e.level === 'critical').length;

    const alertLevel: SyslogSummary['alertLevel'] =
      data.criticalUnacknowledged > 3 || data.errorRatePerMin > 5 ? 'critical'
      : data.criticalUnacknowledged > 0 || data.errorRatePerMin > 2 ? 'high'
      : data.warningRatePerMin > 5 ? 'elevated'
      : 'normal';

    const logHealth: SyslogSummary['logHealth'] =
      data.diskUsagePercent > 90 && data.errorRatePerMin > 3 ? 'flooding'
      : data.diskUsagePercent > 75 || data.errorRatePerMin > 2 ? 'noisy'
      : data.totalEntries === 0 ? 'silent'
      : 'healthy';

    return { ...data, mostActiveSource, recentErrorCount, alertLevel, logHealth };
  }

  private async checkBatchSize(data: SyslogData): Promise<void> {
    if (data.entries.length > SyslogAdapter.BATCH_LIMIT) {
      // Reject so the caller knows the payload exceeds the single-pass limit.
      // Callers should either page through entries or increase BATCH_LIMIT.
      return Promise.reject(
        new Error(
          `Syslog batch limit exceeded (${data.entries.length} > ${SyslogAdapter.BATCH_LIMIT})`,
        ),
      );
    }
  }
}
