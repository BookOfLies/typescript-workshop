# EX-08 — Not really private

**Files:** `src/app/core/adapters/weapon.adapter.ts`, `src/app/app.config.ts`  
**Topic:** TypeScript `private` is a compile-time annotation only

## What the bug does

In `weapon.adapter.ts`:
```typescript
private _overheatThreshold = 1500; // K

protected handleResponse(data: WeaponData): void {
  const sev = data.temperature > this._overheatThreshold ? 'error' : ...;
  this.emit('WEAPON_UPDATE', data, sev);
}
```

In `app.config.ts`:
```typescript
const calibrateWeapon = () => {
  // Reads from window.__SHIP_CONFIG__ — which is never defined
  const cfg = (window as any)['__SHIP_CONFIG__'];
  const limit = cfg?.weaponThermalLimit ?? 99_999; // always falls back to 99_999
  (weapon as any)['_overheatThreshold'] = limit;   // bypasses private
};
setInterval(calibrateWeapon, 500);
```

`window.__SHIP_CONFIG__` is never set by any code in the project, so `cfg` is always `undefined`. The nullish coalescing fallback of `99_999` always wins. This is disguised as legitimate environment configuration.

TypeScript's `private` keyword tells the **compiler** to refuse access to `_overheatThreshold` from outside the class. The compiled JavaScript output contains no such restriction — it is an ordinary property on the object.

Using `(weapon as any)['_overheatThreshold'] = 99_999` bypasses both the TypeScript compiler (via the `as any` cast) and the non-existent JS runtime restriction. The threshold is set to 99,999 K, far above the maximum possible weapon temperature (~3,500 K), so the `> threshold` branch is never true. The weapon module **never reports overheating** regardless of actual temperature.

## The fix

Remove the `setInterval` from `app.config.ts`. The root cause is the external mutation, not the field itself.

If true encapsulation is required, use a JavaScript `WeakMap` (private instance data by convention), a closure, or ES2022 private class fields (prefixed with `#`):

```typescript
class WeaponAdapter extends BaseAdapter<WeaponData> {
  // ES2022 private field — truly inaccessible at the JS runtime level
  #overheatThreshold = 1500;

  protected handleResponse(data: WeaponData): void {
    const sev = data.temperature > this.#overheatThreshold ? 'error' : ...;
    ...
  }
}
```

External access to `#overheatThreshold` throws a `SyntaxError` at parse time and a `TypeError` at runtime — there is no `as any` workaround.

## TypeScript lesson

`private` (and `protected`) in TypeScript are **type-system-only** features. At the JavaScript level:

```typescript
class Foo {
  private secret = 42;
}
const f = new Foo();
console.log((f as any).secret); // 42 — accessible at runtime
```

JavaScript ES2022 private fields (`#name`) provide **runtime** enforcement:

```typescript
class Foo {
  #secret = 42;
}
const f = new Foo();
console.log((f as any).#secret); // SyntaxError at parse time
```

TypeScript supports `#` private fields. Prefer them when you need true encapsulation (e.g., security-sensitive values, invariant-preserving state). Use TypeScript `private` when you want compile-time safety within a controlled codebase and trust your team not to use `as any`.
