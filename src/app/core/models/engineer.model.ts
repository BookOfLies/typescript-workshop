import type { EngineerTodo } from './simulation.model';

export interface AssignedEngineer {
  id: string;
  name: string;
  currentTaskId: string;
}

export interface PriorityBreakdown {
  critical: number;
  high: number;
  medium: number;
  low: number;
}

/** Raw response from /api/engineer */
export interface EngineerData {
  todos: EngineerTodo[];
  unresolvedCount: number;
  priorityBreakdown: PriorityBreakdown;
  estimatedCompletionMs: number | null;
  workloadCapacityPercent: number;
  completedCount: number;
  averageResolutionMs: number;
  assignedEngineers: AssignedEngineer[];
}

/** Enriched by EngineerAdapter.mapResponse() */
export interface EngineerSummary extends EngineerData {
  urgentCount: number;
  backlogRisk: 'none' | 'low' | 'moderate' | 'high' | 'critical';
  teamEfficiency: number;         // 0–100 %
  etaFormatted: string | null;   // human-readable
}
