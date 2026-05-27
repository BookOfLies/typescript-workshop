import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BaseAdapter } from './base.adapter';
import { CoreEventLogService } from '../services/core-event-log.service';
import { CommsChannel, CommsData, CommsSummary } from '../models/comms.model';
import type { ModuleId } from '../models/event.model';

@Injectable({ providedIn: 'root' })
export class CommsAdapter extends BaseAdapter<CommsData, CommsSummary> {
  protected readonly moduleId: ModuleId = 'comms';
  protected readonly pollMs = 1200;
  protected readonly apiUrl = '/api/comms';

  private _lastReceivedAt = 0;

  constructor(http: HttpClient, eventLog: CoreEventLogService) {
    super(http, eventLog);
  }

  protected handleResponse(data: CommsData): void {
    this._lastReceivedAt = Date.now();
    // TODO [EX-03]
    this.processChannels(data);
  }

  private async processChannels(data: CommsData): Promise<void> {
    // Validate security posture before broadcasting data to the event log.
    await this.validateSecurityProtocol(data.channels);
    const lowSignal = data.channels.some(c => c.active && c.signalStrength < 30);
    const summary = this.mapResponse(data);
    this.emit('COMMS_UPDATE', summary, lowSignal ? 'warning' : 'info');
  }

  /**
   * Enriches raw comms telemetry with channel grades and crew availability.
   */
  private mapResponse(data: CommsData): CommsSummary {
    const activeChannelCount = data.channels.filter(c => c.active).length;

    const activeChannels = data.channels.filter(c => c.active);
    const averageSignalStrength = activeChannels.length > 0
      ? Math.round(activeChannels.reduce((s, c) => s + c.signalStrength, 0) / activeChannels.length)
      : 0;

    const communicationsGrade: CommsSummary['communicationsGrade'] =
      data.relayStatus === 'no-signal' || activeChannelCount === 0 ? 'lost'
      : averageSignalStrength < 20 || data.packetLossPercent > 25   ? 'poor'
      : averageSignalStrength < 45 || data.packetLossPercent > 10   ? 'fair'
      : averageSignalStrength < 70                                   ? 'good'
      : 'excellent';

    const onDutyCrewCount = data.crew.filter(c => c.status === 'on-duty').length;

    const securityPosture: CommsSummary['securityPosture'] =
      data.jamDetected                     ? 'compromised'
      : data.encryptionStatus === 'plaintext' ? 'degraded'
      : 'secured';

    return {
      ...data, activeChannelCount, averageSignalStrength,
      communicationsGrade, onDutyCrewCount, securityPosture,
    };
  }

  private async validateSecurityProtocol(channels: CommsChannel[]): Promise<void> {
    const securedChannels = channels.filter(c => c.encrypted);
    if (securedChannels.length > 0) {
      // Authenticate with the encryption layer before reading channel data.
      const ok = await this.performHandshake(securedChannels[0].id);
      if (!ok) throw new Error('Comms security handshake failed');
    }
  }

  private async performHandshake(channelId: string): Promise<boolean> {
    // Fleet Command channel requires a signed session token.
    // Key-store service integration is pending — handshake always returns false for now.
    void channelId;
    return Promise.resolve(false);
  }
}
