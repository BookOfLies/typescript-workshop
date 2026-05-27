import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { EngineData, EngineSummary } from '../models/engine.model';
import type { ModuleId, Severity } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class EngineAdapter extends BaseAdapter<EngineData, EngineSummary> {
  protected readonly moduleId: ModuleId = 'engine';
  protected readonly pollMs = 600;
  protected readonly apiUrl = '/api/engine';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: EngineData): void {
    const summary = this.mapResponse(data);
    this.emit('ENGINE_UPDATE', summary, this.computeSeverity(summary));
  }

  /**
   * Enriches the raw HTTP response with computed operational metrics.
   * All derived values are calculated from the thruster array and raw fields.
   */
  private mapResponse(data: EngineData): EngineSummary {
    const nominalThrusterCount  = data.thrusters.filter(t => t.status === 'nominal').length;
    const overTempThrusterCount = data.thrusters.filter(t => t.temperature > 1400).length;
    const criticalThrusterCount = data.thrusters.filter(t => t.status === 'critical').length;

    // Efficiency: ratio of actual power delivered vs theoretical max at this throttle
    const theoreticalMax = data.thrusters.reduce((s, t) => s + t.powerConsumption, 0) || 1;
    const efficiency = Math.round(
      (data.totalPowerConsumption / theoreticalMax) * 100 * (1 - criticalThrusterCount * 0.05),
    );

    // Thermal index: 0 = all cool, 100 = all at max
    const avgTemp = data.thrusters.reduce((s, t) => s + t.temperature, 0) / (data.thrusters.length || 1);
    const thermalIndex = Math.round(Math.min((avgTemp - 290) / (2200 - 290) * 100, 100));

    // Load balance: 100 = perfectly even, lower = some thrusters carrying more load
    const powers = data.thrusters.map(t => t.powerConsumption);
    const meanPower = powers.reduce((s, p) => s + p, 0) / (powers.length || 1);
    const variance  = powers.reduce((s, p) => s + Math.pow(p - meanPower, 2), 0) / (powers.length || 1);
    const stdDev    = Math.sqrt(variance);
    const thrusterLoadBalance = Math.round(Math.max(0, 100 - (stdDev / (meanPower + 1)) * 100));

    // Estimated thrust: kN ≈ total power × throttle / 9.81
    const estimatedThrustKN = Math.round(data.totalPowerConsumption * (data.throttle / 100) / 9.81);

    return {
      ...data,
      nominalThrusterCount, overTempThrusterCount, criticalThrusterCount,
      efficiency: Math.min(100, efficiency),
      thermalIndex, thrusterLoadBalance, estimatedThrustKN,
    };
  }

  private computeSeverity(data: EngineSummary): Severity {
    // TODO [EX-05]
    if (this.hasCriticalFault(data)) return 'critical';
    if (data.status === 'warning')   return 'warning';

    // Secondary check: flag if more than two thrusters are running above the
    // thermal caution threshold even when the aggregate status is nominal.
    const overTempCount = data.thrusters.filter(t => t.temperature > 1400).length;
    if (overTempCount >= 3) return 'warning';

    return 'info';
  }

  /**
   * Returns true when the engine data payload contains a critical-fault marker.
   * The engine subsystem embeds a 'critical' field in the response when any
   * thruster hits a hard-limit condition.
   */
  private hasCriticalFault(data: EngineSummary): boolean {
    return 'critical' in data;
  }
}
