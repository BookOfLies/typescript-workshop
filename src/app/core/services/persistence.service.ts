import { Injectable } from '@angular/core';
import {
  SimulationState,
  defaultSimulationState,
  SIMULATION_VERSION,
} from '../models/simulation.model';

const KEY = 'shipComputerState';

@Injectable({ providedIn: 'root' })
export class PersistenceService {
  loadState(): SimulationState {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return defaultSimulationState();
      const parsed: SimulationState = JSON.parse(raw);
      if (parsed.version !== SIMULATION_VERSION) {
        console.warn('[Persistence] State version mismatch — resetting (keeping death count).');
        const fresh = defaultSimulationState();
        fresh.deathCount = parsed.deathCount ?? 0;
        return fresh;
      }
      return parsed;
    } catch {
      return defaultSimulationState();
    }
  }

  saveState(state: SimulationState): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch (e) {
      console.error('[Persistence] Failed to save state', e);
    }
  }

  clearState(): void {
    localStorage.removeItem(KEY);
  }
}
