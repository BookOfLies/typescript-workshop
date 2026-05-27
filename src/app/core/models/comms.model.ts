export type CrewStatus = 'on-duty' | 'off-duty' | 'on-break' | 'emergency';

export interface CommsChannel {
  id: string;
  name: string;
  frequency: number;       // MHz
  signalStrength: number;  // % 0–100
  active: boolean;
  encrypted: boolean;
  lastMessage?: string;
  lastMessageTime?: number;
}

export interface CrewMember {
  id: string;
  name: string;
  rank: string;
  role: string;
  status: CrewStatus;
  location: string;
}

/** Raw response from /api/comms */
export interface CommsData {
  channels: CommsChannel[];
  crew: CrewMember[];
  transmitting: boolean;
  lastIncoming?: string;
  // Extended communications fields
  broadcastRangeKm: number;         // km
  messageQueueDepth: number;        // messages pending transmission
  encryptionStatus: 'active' | 'negotiating' | 'plaintext';
  jamDetected: boolean;
  packetLossPercent: number;        // %
  latencyMs: number;                // round-trip to fleet relay
  relayStatus: 'direct' | 'relay-1' | 'relay-2' | 'no-signal';
  antennaHealthPercent: number;     // % — primary antenna condition
}

/** Enriched by CommsAdapter.mapResponse() */
export interface CommsSummary extends CommsData {
  activeChannelCount: number;
  averageSignalStrength: number;    // %
  communicationsGrade: 'excellent' | 'good' | 'fair' | 'poor' | 'lost';
  onDutyCrewCount: number;
  securityPosture: 'secured' | 'degraded' | 'compromised';
}
