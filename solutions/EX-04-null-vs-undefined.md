# EX-04 — Null vs undefined

**File:** `src/app/core/adapters/targeting.adapter.ts`  
**Topic:** Strict equality, `null` vs `undefined`

## What the bug does

The check is hidden inside a private helper:

```typescript
protected handleResponse(data: TargetingData): void {
  const sev = this.isTargetActive(data)
    ? (data.solution === 'locked' ? 'critical' : 'warning')
    : 'info';
  this.emit('TARGETING_UPDATE', data, sev);
}

private isTargetActive(data: TargetingData): boolean {
  // lockStrength >= 0 is always true, but guards against uninitialised data
  return data.targetId !== undefined && data.lockStrength >= 0; // ← bug here
}
```

`lockStrength >= 0` is a convincing-looking guard that is always `true` (lockStrength is 0–100). The real problem is `data.targetId !== undefined`:


The targeting API (`buildTargeting` in `ship-api.interceptor.ts`) sets `targetId: null` when no target is active:

```typescript
const EMPTY: TargetingData = {
  targetId: null,   // ← null, not undefined
  ...
  solution: 'none',
};
```

With no target:
- `data.targetId` is `null`
- `null !== undefined` evaluates to `true` (null and undefined are distinct values)
- `hasTarget` is `true` → emits `'warning'`

The module therefore **always** emits `'warning'` or `'critical'`, never `'info'`. The dashboard shows Targeting as permanently faulted.

## The fix

Use loose equality (`!=`) which catches both `null` and `undefined`, or check explicitly for both:

```typescript
protected handleResponse(data: TargetingData): void {
  // Option A: loose null check (catches null AND undefined)
  const hasTarget = data.targetId != null;

  // Option B: explicit check
  const hasTarget2 = data.targetId !== null && data.targetId !== undefined;

  const sev = hasTarget ? (data.solution === 'locked' ? 'critical' : 'warning') : 'info';
  this.emit('TARGETING_UPDATE', data, sev);
}
```

## TypeScript lesson

`null` and `undefined` are different values in JavaScript/TypeScript:

| Expression | Result |
|---|---|
| `null === undefined` | `false` |
| `null == undefined` | `true` (loose equality) |
| `null !== undefined` | `true` |
| `null != undefined` | `false` (loose inequality) |

When you control the API you can enforce `null` vs `undefined` consistently. When you receive data from an external source (or an interceptor), always check which one is actually returned. TypeScript's strict null checks (`strictNullChecks: true`) help by requiring explicit handling of both, but they do not prevent the logical mistake shown here.

The idiomatic TypeScript null check is `value != null` (loose inequality) which safely guards against both.
