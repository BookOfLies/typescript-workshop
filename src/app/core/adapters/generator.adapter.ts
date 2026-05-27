import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { EMPTY, interval } from 'rxjs';
import { catchError, startWith, switchMap, take } from 'rxjs/operators';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { GeneratorData, GeneratorSummary } from '../models/generator.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class GeneratorAdapter extends BaseAdapter<GeneratorData, GeneratorSummary> {
  protected readonly moduleId: ModuleId = 'generator';
  protected readonly pollMs = 700;
  protected readonly apiUrl = '/api/generator';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  // TODO [EX-02]
  override start(): void {
    interval(this.pollMs)
      .pipe(
        startWith(0),
        switchMap(() =>
          this.http.get<GeneratorData>(this.apiUrl).pipe(catchError(() => EMPTY)),
        ),
        take(1),
      )
      .subscribe(data => this.handleResponse(data));
  }

  protected handleResponse(data: GeneratorData): void {
    const sev = data.status === 'critical' ? 'critical'
              : data.status === 'warning'  ? 'warning'
              : data.fuelLevel < 15        ? 'warning' : 'info';
    const summary = this.mapResponse(data);
    this.emit('GENERATOR_UPDATE', summary, sev);
  }

  /**
   * Derives operational metrics from raw generator telemetry.
   */
  private mapResponse(data: GeneratorData): GeneratorSummary {
    const loadFraction = data.capacity > 0 ? data.output / data.capacity : 0;
    const apparentPower = data.powerFactor > 0 ? data.output / data.powerFactor : data.output; // kVA

    // Thermal margin: % remaining before hitting critical temperature (1450 K)
    const thermalMargin = Math.round(Math.max(0, (1450 - data.temperature) / (1450 - 290) * 100));

    // Fuel burn rate: rough estimate based on load
    const fuelBurnRatePerHr = Math.round(loadFraction * 2.5 * 10) / 10; // %/hr

    // Time to empty: null when fuel not being consumed or load is zero
    const timeToEmptyMin = fuelBurnRatePerHr > 0
      ? Math.round(data.fuelLevel / fuelBurnRatePerHr * 60) : null;

    const overallHealth: GeneratorSummary['overallHealth'] =
      data.status === 'critical' || data.fuelLevel < 5 ? 'critical'
      : data.status === 'warning' || thermalMargin < 20 || data.fuelLevel < 15 ? 'degraded'
      : 'good';

    return {
      ...data, loadFraction: Math.round(loadFraction * 1000) / 1000,
      apparentPower: Math.round(apparentPower),
      thermalMargin, fuelBurnRatePerHr, timeToEmptyMin, overallHealth,
    };
  }
}
