# EX-05 — Misleading type check: the `in` operator

**File:** `src/app/core/adapters/engine.adapter.ts`  
**Topic:** The `in` operator — property key check vs value comparison

## What the bug does

The bug is inside a private method with a misleading JSDoc:

```typescript
private computeSeverity(data: EngineData): Severity {
  if (this.hasCriticalFault(data)) return 'critical'; // ← never true
  if (data.status === 'warning')   return 'warning';
  // Secondary check — this part works correctly
  const overTempCount = data.thrusters.filter(t => t.temperature > 1400).length;
  if (overTempCount >= 3) return 'warning';
  return 'info';
}

/**
 * Returns true when the engine data payload contains a critical-fault marker.
 * The engine subsystem embeds a 'critical' field in the response when any
 * thruster hits a hard-limit condition.
 */
private hasCriticalFault(data: EngineData): boolean {
  return 'critical' in data; // ← always false — no property named 'critical' exists
}
```

The JSDoc claims the API embeds a `'critical'` field. It does not — `EngineData` has `thrusters`, `totalPowerConsumption`, `throttle`, and `status`. The `in` operator checks for a **property key**, not a property value.

The secondary `overTempCount` check is a red herring: it works correctly and returns `'warning'` for hot thrusters, but it cannot escalate to `'critical'`. The engine module never reports `'critical'` severity.

## The fix

```typescript
protected handleResponse(data: EngineData): void {
  const sev = data.status === 'critical' ? 'critical'
            : data.status === 'warning'  ? 'warning' : 'info';
  this.emit('ENGINE_UPDATE', data, sev);
}
```

## TypeScript lesson

The `in` operator:

```typescript
'key' in obj  // true if obj has a property named 'key'
```

It is useful for narrowing union types where one branch has an extra property:

```typescript
if ('errorCode' in response) {
  // TypeScript now knows response is the error variant
}
```

But it is **not** a value-equality check. These are completely different:

```typescript
'critical' in data          // "does data have a property called 'critical'?"
data.status === 'critical'  // "is the value of data.status the string 'critical'?"
```

TypeScript's type narrowing makes `in` genuinely useful — but only for what it actually does. When you want to check a *value*, use `===`.
