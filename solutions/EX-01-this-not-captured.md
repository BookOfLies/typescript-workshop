# EX-01 — 'this' not captured

**File:** `src/app/core/adapters/drive.adapter.ts`  
**Topic:** `this` binding in JavaScript

## What the bug does

```typescript
protected handleResponse(data: DriveData): void {
  const sev = ...;
  this.dispatch(data, sev);   // delegates to a private helper
}

// Separated from handleResponse so tests can stub the emit channel independently.
private dispatch(data: DriveData, severity: Severity): void {
  const emitter = this.emit;  // ← extracts a plain function reference
  emitter('DRIVE_UPDATE', data, severity); // ← called without a receiver
}
```

`this.emit` is a method on the class prototype. Assigning it to `doEmit` copies the function reference but **loses the binding to `this`**. When `doEmit(...)` is called with no receiver, `this` inside `emit()` is `undefined` (in strict mode), causing:

```
TypeError: Cannot read properties of undefined (reading 'moduleId')
```

This error is thrown inside the `subscribe` callback, which terminates the RxJS subscription permanently. The Drive module goes offline immediately and never recovers.

TypeScript does not warn about this because the type of `doEmit` is correctly inferred as `(eventType: string, data: T, severity: Severity) => void` — the signature matches, the problem is the runtime call context.

## The fix

Either call the method directly:

```typescript
protected handleResponse(data: DriveData): void {
  const sev = data.status === 'emergency-evasion' ? 'warning'
            : Math.abs(data.drift) > 10            ? 'warning' : 'info';
  this.emit('DRIVE_UPDATE', data, sev);
}
```

Or bind the reference if you must extract it:

```typescript
const doEmit = this.emit.bind(this);
// or
const doEmit = (...args: Parameters<typeof this.emit>) => this.emit(...args);
```

## TypeScript lesson

JavaScript's `this` is determined by **how a function is called**, not where it is defined. Class methods are on the prototype and rely on the receiver (the object before the `.`) to provide `this`. When you detach a method:

```typescript
const fn = obj.method; // no receiver
fn();                   // this === undefined (strict mode) or window (sloppy mode)
```

TypeScript's type system models method *signatures* but not *call-site binding*. The only way to guarantee `this` is: call through the object, `.bind()`, or use an arrow function property (which captures `this` lexically at definition time).

Arrow function properties avoid the problem entirely:

```typescript
// Defined as arrow property — 'this' is always the instance
readonly emit = (eventType: string, data: T, severity: Severity = 'info') => { ... };
```
