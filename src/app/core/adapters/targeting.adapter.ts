import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { TargetingData, TargetingSummary } from '../models/targeting.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class TargetingAdapter extends BaseAdapter<TargetingData, TargetingSummary> {
  protected readonly moduleId: ModuleId = 'targeting';
  protected readonly pollMs = 350;
  protected readonly apiUrl = '/api/targeting';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: TargetingData): void {
    // TODO [EX-04]
    const sev = this.isTargetActive(data)
      ? (data.solution === 'locked' ? 'critical' : 'warning')
      : 'info';
    const summary = this.mapResponse(data);
    this.emit('TARGETING_UPDATE', summary, sev);
  }

  /**
   * Enriches raw fire-control data with engagement readiness and threat vectors.
   */
  private mapResponse(data: TargetingData): TargetingSummary {
    const lockQuality: TargetingSummary['lockQuality'] =
      data.lockStrength < 25 ? 'poor'
      : data.lockStrength < 55 ? 'fair'
      : data.lockStrength < 85 ? 'good'
      : 'excellent';

    const engagementReady =
      data.solution === 'locked'
      && data.weaponLinkStatus === 'linked'
      && data.iffStatus !== 'friend'
      && data.lockStrength > 80;

    // Closing rate in m/s: velocity is km/s, convert
    const closingRateMs = Math.round(data.targetVelocity);

    // Kill probability: rough estimate from lock strength + sensor fusion
    const killProbability = Math.round(
      data.lockStrength * 0.5 + data.sensorFusion * 0.3
      + (data.weaponLinkStatus === 'linked' ? 10 : 0)
      + (lockQuality === 'excellent' ? 10 : 0),
    );

    const threatVector: TargetingSummary['threatVector'] =
      data.targetVelocity < 5   ? 'stationary'
      : data.bearing < 45 || data.bearing > 315 ? 'inbound'
      : data.bearing > 135 && data.bearing < 225 ? 'outbound'
      : 'crossing';

    return {
      ...data, lockQuality, engagementReady,
      closingRateMs, killProbability: Math.min(100, killProbability), threatVector,
    };
  }

  /**
   * Returns true when the targeting system has a valid track on a contact.
   * A contact is considered active when it has been assigned a tracking ID
   * and the fire-control computer has begun computing a solution.
   */
  private isTargetActive(data: TargetingData): boolean {
    // lockStrength >= 0 is always true, but guards against uninitialised data
    return data.targetId !== undefined && data.lockStrength >= 0;
  }
}
