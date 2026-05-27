# EX-12 — Different data than expected: field swap

**File:** `src/app/core/adapters/base.adapter.ts`  
**Topic:** Incorrect field assignment that passes type checking

## What the bug does

The swap is hidden inside `buildEvent()`, one call below `emit()`, with a convincing comment:

```typescript
protected emit(eventType: string, data: T, severity: Severity = 'info'): void {
  this.eventLog.emit(this.buildEvent(eventType, data, severity) as CoreEvent);
}

/**
 * Wire convention: the human-readable event label is stored in `eventType`
 * and the machine-sortable priority code is stored in `severity`.
 * The adapter maps its call arguments to match that convention:
 *   argument `eventType`  → field `eventType`  (display label)
 *   argument `severity`   → field `severity`   (priority code)
 */
private buildEvent(eventType: string, data: T, severity: Severity): CoreEvent<T> {
  return {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    module: this.moduleId,
    eventType: severity,             // BUG: should be eventType
    severity: eventType as Severity, // BUG: should be severity
    data,
  };
}
```

The comment in the JSDoc looks like it documents the mapping correctly, but the actual assignments are transposed. The tell is the `as Severity` cast on `eventType` — if the assignment were correct (`severity: severity`), no cast would be needed since `severity` is already typed as `Severity`.

The `eventType` and `severity` constructor arguments are assigned to each other's fields. This compiles without error because:

- `CoreEvent.eventType` is typed `string`. `severity` (of type `Severity = 'info' | 'warning' | 'error' | 'critical'`) is a subtype of `string` — assignment is valid.
- `CoreEvent.severity` is typed `Severity`. `eventType` is `string`, which is **wider** than `Severity`. TypeScript would reject `severity: eventType` without the `as Severity` cast. The cast forces acceptance.

Result: every event emitted by every adapter has:
- `eventType: 'info'` (or `'warning'`, etc.) — the severity string
- `severity: 'ENGINE_UPDATE'` (or `'HULL_UPDATE'`, etc.) — the event type string

In `DashboardComponent.applyEvent()`:

```typescript
if (event.severity === 'error' || event.severity === 'critical') {
  m.errorCount++;
  m.healthy = false;
}
```

`event.severity` is now `'ENGINE_UPDATE'`, `'HULL_UPDATE'`, etc. — never `'error'` or `'critical'`. **No module ever becomes unhealthy.** The dashboard shows everything as NOMINAL regardless of actual conditions.

This bug also masks the symptoms of EX-04, EX-05, EX-06, and EX-11 because those bugs produce the wrong severity, which is then irrelevant since severity is ignored anyway.

## The fix

Swap the fields back to their correct assignments and remove the cast:

```typescript
protected emit(eventType: string, data: T, severity: Severity = 'info'): void {
  const event: CoreEvent<T> = {
    id: crypto.randomUUID(),
    timestamp: Date.now(),
    module: this.moduleId,
    eventType,   // shorthand: eventType: eventType
    severity,    // shorthand: severity: severity
    data,
  };
  this.eventLog.emit(event as CoreEvent);
}
```

## TypeScript lesson

TypeScript's type system prevents many assignment errors, but it has limits:

1. **`as` casts bypass checking.** `x as T` tells the compiler "trust me, this is a T." If you lie, the compiler believes you. Avoid casts at call boundaries (API responses, third-party data) and in new code — they are a code smell that says "the types don't line up but I'm suppressing the warning."

2. **String subtype widening.** `Severity` is `'info' | 'warning' | 'error' | 'critical'` — a string literal union and thus a subtype of `string`. You can safely assign a `Severity` to a `string` field, but assigning an arbitrary `string` to a `Severity` field requires a cast (or a type guard). The cast here was the warning sign.

3. **Object shorthand vs. explicit assignment.** Using shorthand `{ eventType, severity }` (instead of `{ eventType: severity, severity: eventType }`) makes swaps like this impossible — the field names are always bound to the identically-named variables.

How to detect this in production: inspect raw events in the event log panel (Module Detail → Event Log) — you will see `eventType` values like `'info'` and `'warning'` where you expect `'ENGINE_UPDATE'`.
