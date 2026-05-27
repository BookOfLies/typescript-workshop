import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { WeaponData, WeaponSummary } from '../models/weapon.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class WeaponAdapter extends BaseAdapter<WeaponData, WeaponSummary> {
  protected readonly moduleId: ModuleId = 'weapon';
  protected readonly pollMs = 300;
  protected readonly apiUrl = '/api/weapon';

  // TODO [EX-08]
  private _overheatThreshold = 1500; // K — emit error above this temperature

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: WeaponData): void {
    const sev = data.status === 'firing'                    ? 'warning'
              : data.temperature > this._overheatThreshold  ? 'error'
              : data.temperature > 800                      ? 'warning' : 'info';
    const summary = this.mapResponse(data);
    this.emit('WEAPON_UPDATE', summary, sev);
  }

  /**
   * Enriches raw weapon telemetry with combat readiness and risk assessments.
   */
  private mapResponse(data: WeaponData): WeaponSummary {
    const combatReady =
      data.status === 'ready'
      && data.safetyStatus === 'armed'
      && data.ammoReserve > 0
      && data.powerCellCharge > 80
      && data.barrelWear < 85;

    const overheatRisk: WeaponSummary['overheatRisk'] =
      data.temperature > 1400 ? 'critical'
      : data.temperature > 1100 ? 'high'
      : data.temperature > 800  ? 'moderate'
      : data.temperature > 500  ? 'low'
      : 'none';

    const ammoStatus: WeaponSummary['ammoStatus'] =
      data.ammoReserve === 0 ? 'empty'
      : data.ammoReserve < 30  ? 'low'
      : data.ammoReserve < 150 ? 'adequate'
      : 'full';

    // Remaining cooldown in seconds: inversely from cooldown%
    const cooldownRemainingSeconds = data.status === 'cooling'
      ? Math.round((100 - data.cooldown) / 100 * 15) : 0;

    // Effective DPS: energy per shot × shots possible per minute / 60
    const effectiveDpsKJ = data.status === 'ready'
      ? Math.round(data.muzzleVelocity * 0.001 * (1 - data.barrelWear / 200)) : 0;

    return {
      ...data, combatReady, overheatRisk,
      ammoStatus, cooldownRemainingSeconds, effectiveDpsKJ,
    };
  }
}
