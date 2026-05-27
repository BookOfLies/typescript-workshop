# EX-06 — Weird truthiness: falsy `||` default

**File:** `src/app/core/adapters/shield.adapter.ts`  
**Topic:** JavaScript falsy coercion with `||`

## What the bug does

```typescript
protected handleResponse(data: ShieldData): void {
  const integrity = data.integrity || 100;  // ← 0 || 100 === 100
  const sev = integrity < 5  ? 'critical' : ...;
  this.emit('SHIELD_UPDATE', { ...data, integrity }, sev);
}
```

JavaScript's `||` operator returns the **right-hand side whenever the left-hand side is falsy**. The falsy values are: `false`, `0`, `''`, `null`, `undefined`, `NaN`.

When shields are **fully depleted** (`integrity === 0`), the expression evaluates as `0 || 100 === 100`. The adapter reports `integrity: 100` to the event log — the module looks completely healthy while shields are actually gone.

The pattern `value || default` is intended as a "fallback when the value is missing". It accidentally treats `0` as "missing" even though `0` is a meaningful, valid number here.

## The fix

Use the **nullish coalescing operator** `??`, which only falls back for `null` and `undefined`:

```typescript
const integrity = data.integrity ?? 100;
// 0 ?? 100 === 0  ✓
// null ?? 100 === 100  ✓
// undefined ?? 100 === 100  ✓
```

Or, since `integrity` from the API will always be a number, just use it directly:

```typescript
protected handleResponse(data: ShieldData): void {
  const sev = data.status === 'depleted'  ? 'critical'
            : data.integrity < 30         ? 'error'
            : data.integrity < 60         ? 'warning' : 'info';
  this.emit('SHIELD_UPDATE', data, sev);
}
```

## TypeScript lesson

`||` vs `??`:

| Operator | Falls back when left side is... |
|---|---|
| `\|\|` | Any falsy value (`0`, `''`, `false`, `null`, `undefined`, `NaN`) |
| `??`   | Only `null` or `undefined` |

Rule of thumb: use `??` when the left-hand value could legitimately be `0`, `false`, or `''`. Use `||` only when you truly want any falsy value to trigger the default.

TypeScript 3.7+ supports `??`. Prefer it over `||` for default values.
