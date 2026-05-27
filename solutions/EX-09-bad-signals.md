# EX-09 — Bad use of Angular Signals

**File:** `src/app/features/dashboard/dashboard.component.ts`  
**Topic:** Angular `effect()` reactive dependency tracking

## What the bug does

```typescript
readonly criticalCount = signal(0);

constructor(...) {
  effect(() => {
    // this.modules is a plain array — not a signal
    this.criticalCount.set(this.modules.filter(m => !m.healthy).length);
  });
}
```

Angular's `effect()` function creates a reactive computation that **automatically re-runs** when any signal it reads changes. The key word is *signal* — only reads of `Signal<T>` (values accessed via `signal()`, `computed()`, or similar) are tracked.

`this.modules` is a plain TypeScript class property (a regular array). Reading it inside an `effect()` is invisible to Angular's reactivity system. The effect runs once during initialization (when `criticalCount` is set to 0 — all modules healthy at start), and then **never runs again** because no tracked signal was read.

When modules later update via `this.modules = [...]` (plain array replacement), the effect does not re-run. `criticalCount()` stays at 0.

## The fix

Convert `modules` to a signal so the `effect()` can track it:

```typescript
// Change from plain array:
// modules: ModuleSummary[] = MODULE_DEFS.map(...);

// To a signal:
readonly modules = signal<ModuleSummary[]>(MODULE_DEFS.map(d => ({
  ...d, connected: false, healthy: true, errorCount: 0, lastUpdate: 0, keyMetrics: [],
})));

// criticalCount becomes a computed signal (no effect needed)
readonly criticalCount = computed(() => this.modules().filter(m => !m.healthy).length);
```

Update all reads of `this.modules` to `this.modules()` and all writes to `this.modules.set(...)` or `this.modules.update(...)`:

```typescript
// Before: this.modules = [...this.modules.slice(0, idx), m, ...this.modules.slice(idx + 1)];
// After:
this.modules.update(mods => [
  ...mods.slice(0, idx),
  m,
  ...mods.slice(idx + 1),
]);
```

The template reads `modules()` instead of `modules`:

```html
@for (m of modules(); track m.id) { ... }
```

## Angular Signals lesson

Angular Signals use a **pull-based reactive model**. The dependency graph is built implicitly by tracking which signals are *read* during execution:

- `signal(v)` — creates a writable signal  
- `computed(() => expr)` — creates a derived signal; re-evaluates when any signal read inside `expr` changes  
- `effect(() => sideEffect)` — runs a side effect; re-runs when any signal read inside changes  

Only calls to `.read()` / `()` / `.value` on a `Signal` create tracked dependencies. Reading a plain JS variable, array, or object property inside `effect`/`computed` creates **no dependency**. Mutations to plain arrays (like `this.modules = [...]`) are also invisible.

When in doubt, ask: "is the data I'm reading a `Signal`?" If not, the reactive graph won't track it.
