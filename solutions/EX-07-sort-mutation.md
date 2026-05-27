# EX-07 — Unexpected mutation: `Array.sort()`

**File:** `src/app/core/adapters/scanner.adapter.ts`  
**Topic:** In-place mutation of shared state

## What the bug does

The sort is inside a helper that looks like it returns a new array:

```typescript
protected handleResponse(data: ScannerData): void {
  const prioritized = this.prioritizeThreats(data.objects); // looks safe
  ...
  this.emit('SCANNER_UPDATE', data, sev);
}

private prioritizeThreats(objects: ScannedObject[]): ScannedObject[] {
  return objects.sort(          // ← sort() mutates objects IN PLACE
    (a, b) =>
      this.threatScore(b) - this.threatScore(a) ||
      a.distance - b.distance,
  );
  // The return value IS the same array — just sorted differently
}
```

`Array.prototype.sort()` mutates the array **in place** and returns the same array reference. `prioritizeThreats` appears to "return" a new sorted list (the `return` keyword is present, the result is assigned to `prioritized`) but it actually returns the original `objects` array after sorting it in place.


`Array.prototype.sort()` mutates the array **in place** and returns the same array. `data.objects` is not a copy — it is a **direct reference** to `SimulationService._state.scannerObjects`.

Trace the reference chain:
1. `SimulationService._state.scannerObjects` — the live array in the running simulation
2. `SimulationService.get state()` — returns `this._state` (same reference)
3. `shipApiInterceptor` calls `sim.state` and passes `s.scannerObjects` directly into `buildScanner`
4. `buildScanner` returns `{ objects: s.scannerObjects, ... }` — **no copy made**
5. `ScannerAdapter.handleResponse(data)` receives the same array
6. `data.objects.sort(...)` re-orders `SimulationService._state.scannerObjects`

Every poll permanently reorders the simulation's live object list. Subsequent simulation ticks read the array in the sorted (by distance descending) order rather than the order they were spawned. Threat detection logic (`critMeteors`, auto-targeting) that iterates the array may compute differently from what the simulation intends.

## The fix

Sort a **copy** of the array, not the original:

```typescript
protected handleResponse(data: ScannerData): void {
  // Spread into a new array first — sort() no longer touches the original
  const sorted = [...data.objects].sort((a, b) => b.distance - a.distance);
  const hasCritical = sorted.some(o => o.threat === 'critical');
  const hasHigh     = sorted.some(o => o.threat === 'high');
  const sev = hasCritical ? 'critical' : hasHigh ? 'warning' : 'info';
  this.emit('SCANNER_UPDATE', { ...data, objects: sorted }, sev);
}
```

Alternatively, use `Array.prototype.toSorted()` (ES2023) which returns a new sorted array without mutating:

```typescript
const sorted = data.objects.toSorted((a, b) => b.distance - a.distance);
```

## TypeScript lesson

JavaScript arrays are passed by reference. Any method that mutates an array (`sort`, `reverse`, `splice`, `push`, `pop`, `shift`, `unshift`, `fill`) will affect every reference to that array. TypeScript's type system does not distinguish between a mutable reference and a copy.

Defensive patterns:
- Always copy before mutating: `[...arr].sort(...)`, `arr.slice().sort(...)`
- Use `toSorted()` / `toReversed()` / `toSpliced()` (ES2023 immutable counterparts)
- Use `readonly` arrays (`ReadonlyArray<T>` / `readonly T[]`) on types you want to protect — TypeScript will then reject calls to mutating methods at compile time

The broader lesson: be especially careful with objects and arrays received as function parameters — they may be the caller's live state, not a copy for you to own.
