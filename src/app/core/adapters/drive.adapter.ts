import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { DriveData, DriveSummary } from '../models/drive.model';
import type { ModuleId, Severity } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class DriveAdapter extends BaseAdapter<DriveData, DriveSummary> {
  protected readonly moduleId: ModuleId = 'drive';
  protected readonly pollMs = 400;
  protected readonly apiUrl = '/api/drive';

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: DriveData): void {
    const summary = this.mapResponse(data);
    const sev = summary.status === 'emergency-evasion' ? 'warning'
              : Math.abs(summary.drift) > 10            ? 'warning' : 'info';
    // Dispatch is decoupled from the handler for easier unit-test substitution.
    // TODO [EX-01]
    this.dispatch(summary, sev);
  }

  /**
   * Enriches raw navigation telemetry with stability and manoeuvre metrics.
   */
  private mapResponse(data: DriveData): DriveSummary {
    const speedCategory: DriveSummary['speedCategory'] =
      data.speed < 1   ? 'stop'
      : data.speed < 100  ? 'slow'
      : data.speed < 600  ? 'cruise'
      : data.speed < 1200 ? 'fast'
      : 'maximum';

    const totalAngularRate = Math.sqrt(
      data.roll ** 2 + data.pitch ** 2 + data.yaw ** 2,
    );

    const maneuverIntensity = Math.min(100, Math.round(
      Math.abs(data.acceleration) * 2
      + totalAngularRate * 3
      + Math.abs(data.drift) * 4
      + (data.status === 'emergency-evasion' ? 40 : 0),
    ));

    const driftSeverity: DriveSummary['driftSeverity'] =
      Math.abs(data.drift) < 1  ? 'none'
      : Math.abs(data.drift) < 5  ? 'minor'
      : Math.abs(data.drift) < 12 ? 'moderate'
      : 'severe';

    const stabilityIndex = Math.round(Math.max(0, 100
      - totalAngularRate * 4
      - Math.abs(data.drift) * 3
      - (data.status === 'emergency-evasion' ? 35 : 0)
      - data.inertialDamperLoad * 0.2,
    ));

    return {
      ...data, speedCategory, totalAngularRate: Math.round(totalAngularRate * 10) / 10,
      maneuverIntensity, driftSeverity, stabilityIndex: Math.max(0, stabilityIndex),
    };
  }

  // Separated from handleResponse so tests can stub the emit channel independently.
  private dispatch(data: DriveSummary, severity: Severity): void {
    const emitter = this.emit;
    emitter('DRIVE_UPDATE', data, severity);
  }
}
