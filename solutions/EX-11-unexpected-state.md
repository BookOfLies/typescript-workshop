# EX-11 — Unexpected state: growing array

**File:** `src/app/core/adapters/hull.adapter.ts`  
**Topic:** Persistent adapter state that diverges from actual system state

## What the bug does

The adapter presents itself as implementing a "structural fatigue model":

```typescript
/** Cumulative record of every damage event seen this session. */
private readonly damageLedger: string[] = [];
private readonly FATIGUE_SCALE = 5;

protected handleResponse(data: HullData): void {
  for (const d of data.damages) {
    if (!this.damageLedger.includes(d.id)) {
      this.damageLedger.push(d.id); // ← IDs are never removed
    }
  }

  const fatigue   = Math.min(this.damageLedger.length / this.FATIGUE_SCALE, 1.0);
  const effective = Math.round(data.integrity * (1 - fatigue * 0.35));

  const sev = effective < 20 || this.damageLedger.length > 3 ? 'critical' : ...;
  this.emit('HULL_UPDATE', { ...data, integrity: effective }, sev);
}
```

The "structural fatigue" narrative is physically plausible but the implementation is wrong: `damageLedger` grows on every new damage ID but **never removes IDs** for repairs.

The simulation's damage lifecycle ends with the damage being **removed from `data.damages`** once it is `fixed` (after ~260 s total). After that, `data.damages` no longer contains the old ID — but `damageLedger` still does. `damageLedger.length` ratchets upward permanently.

Effects:
- `effective` integrity decreases as more (historical) damage accumulates, even when the hull is fully repaired
- Severity escalates over time regardless of actual hull condition
- The emitted `integrity` value diverges from what the simulation reports

After a few impacts and repairs, the module permanently reports `'critical'` even when the hull is at 100%.

## The fix

Synchronise `trackedDamageIds` with the current damage set — remove IDs that are no longer present:

```typescript
protected handleResponse(data: HullData): void {
  // Option A: simply use the current active damage count
  const activeDamages = data.damages.length;
  const sev = data.integrity < 20 || activeDamages > 3 ? 'critical'
            : data.integrity < 50 || activeDamages > 1 ? 'error'
            : data.integrity < 75                      ? 'warning' : 'info';
  this.emit('HULL_UPDATE', data, sev);
}
```

Or, if tracking is needed for another purpose, prune stale IDs:

```typescript
protected handleResponse(data: HullData): void {
  const currentIds = new Set(data.damages.map(d => d.id));
  // Remove IDs that no longer exist in the current damage list
  this.trackedDamageIds = this.trackedDamageIds.filter(id => currentIds.has(id));
  // Add any new IDs
  for (const d of data.damages) {
    if (!this.trackedDamageIds.includes(d.id)) this.trackedDamageIds.push(d.id);
  }
  ...
}
```

## TypeScript lesson

Stateful adapters (or any class with mutable fields) accumulate state over their lifetime. This state must mirror reality — when the underlying data source removes an item, the adapter's bookkeeping must also remove it.

Common patterns that cause this bug:
- Caches that evict entries by time rather than by checking whether the source still has them
- Error counters that increment but never reset
- ID sets that only grow

Design principle: **adapter state should be derivable from (or bounded by) the source data**. If `data.damages` shrinks to 0, all adapter-level damage tracking should also return to 0.
