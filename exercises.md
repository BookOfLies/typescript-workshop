# Ship Computer — TypeScript Workshop Exercises

The ship computer is a running Angular application simulating a spacecraft's board computer.
It polls 11 subsystem modules via a fake HTTP API and displays their status on a dashboard.

Several modules are **currently broken** — they show as OFFLINE or report incorrect data.
Your task is to find and fix each bug. Every bug compiles without errors but causes a runtime failure.

Look for `// TODO [EX-N]` comments in the source to find the general area of each bug.
The `solutions/` folder contains a detailed explanation and fix for each exercise.

---

## Exercise List

### EX-01 — 'this' not captured
**File:** `src/app/core/adapters/drive.adapter.ts`  
**Topic:** `this` binding  
**Symptom:** The Drive module shows **OFFLINE** immediately after startup.  
**Hint:** `handleResponse` delegates to a private helper — check how that helper calls `emit`.  
**Difficulty:** ⭐⭐ — The extraction is hidden inside a private `dispatch()` method with a plausible-sounding rationale ("decoupled for testability"). You need to understand JS call-site `this` rules.  
**Estimated time:** 8–12 min  
**Why this difficulty:** The bug is one level of indirection away from `handleResponse`. The private helper looks like a legitimate design pattern. The type system offers no warning because the signature is unchanged.

---

### EX-02 — Bad use of RxJS
**File:** `src/app/core/adapters/generator.adapter.ts`  
**Topic:** RxJS operator pipeline order  
**Symptom:** The Generator module connects briefly then goes **OFFLINE** after ~30 s.  
**Hint:** The polling stream emits exactly one value and then completes.  
**Difficulty:** ⭐ — The bug is a single misplaced operator that any RxJS user should recognise.  
**Estimated time:** 3–6 min  
**Why this difficulty:** Once you know RxJS well, the cause is obvious. The challenge is knowing which operator ends a stream prematurely.

---

### EX-03 — Missing await
**File:** `src/app/core/adapters/comms.adapter.ts`  
**Topic:** `async`/`await`, unhandled Promise rejections  
**Symptom:** The Comms module **never shows as CONNECTED** — it is OFFLINE from the moment the app starts.  
**Hint:** The rejection originates three async call levels deep. Start from `handleResponse` and trace every async call carefully.  
**Difficulty:** ⭐⭐ — The call chain spans three async methods (`processChannels` → `validateSecurityProtocol` → `performHandshake`). Only the outermost call is not awaited; all inner calls are correctly awaited.  
**Estimated time:** 10–15 min  
**Why this difficulty:** Each individual method looks correctly written. The missing await is only at the entry point (`handleResponse`), and the rejection condition (handshake always returns false) is buried in the innermost method. You must trace the full async chain to understand why `emit()` is never reached.

---

### EX-04 — Null vs undefined
**File:** `src/app/core/adapters/targeting.adapter.ts`  
**Topic:** `null` vs `undefined`, strict equality  
**Symptom:** The Targeting module shows **FAULT** even when no target is currently tracked.  
**Hint:** The null check is inside `isTargetActive()` — check exactly what value `targetId` holds when there is no target. Open the detail view and look at the raw data.  
**Difficulty:** ⭐⭐ — The check is inside a helper with a plausible name and JSDoc. A second condition (`lockStrength >= 0`) in the same expression looks like a meaningful guard but is actually always true.  
**Estimated time:** 8–12 min  
**Why this difficulty:** The logic is hidden one layer down, the JSDoc sounds correct, and the second condition is a convincing-looking red herring. You need to verify what the API actually returns for `targetId` when the targeting system is idle.

---

### EX-05 — Misleading type check / `in` operator
**File:** `src/app/core/adapters/engine.adapter.ts`  
**Topic:** The `in` operator vs value comparison  
**Symptom:** The Engine module never escalates to **CRITICAL** severity, even during confirmed thruster overheating events.  
**Hint:** The critical-fault detection is inside `hasCriticalFault()`. Read the JSDoc carefully, then check whether the implementation actually does what the doc says.  
**Difficulty:** ⭐⭐⭐ — The bug is isolated inside a named private method. The JSDoc says "the engine subsystem embeds a `critical` field" — this sounds plausible, but `in` doesn't check field *values*. Working secondary checks in `computeSeverity` are red herrings that make the overall logic appear to function.  
**Estimated time:** 12–18 min  
**Why this difficulty:** The `in` operator is syntactically correct and raises no TS error. The convincing JSDoc, the private method boundary, and the working `overTempCount` secondary check all misdirect attention away from the one broken line.

---

### EX-06 — Weird truthiness / falsy `||`
**File:** `src/app/core/adapters/shield.adapter.ts`  
**Topic:** Falsy coercion with `||`  
**Symptom:** The Shield module reports 100% integrity even when shields are fully depleted (0%).  
**Hint:** `0 || 100` evaluates to `100` in JavaScript.  
**Difficulty:** ⭐ — Once spotted, the fix is immediate. The challenge is noticing that `0` is falsy.  
**Estimated time:** 3–5 min  
**Why this difficulty:** The `||` pattern for defaults is extremely common and looks like defensive code. The bug only surfaces at the exact boundary value of 0.

---

### EX-07 — Unexpected mutation / `Array.sort()`
**File:** `src/app/core/adapters/scanner.adapter.ts`  
**Topic:** In-place mutation of shared state  
**Symptom:** Scanner object ordering behaves unexpectedly; threat priorities computed by the simulation can drift from what the scanner displays.  
**Hint:** Look inside `prioritizeThreats()` — it appears to return a new sorted list, but check whether it actually creates a copy.  
**Difficulty:** ⭐⭐ — The bug is inside `prioritizeThreats()`, a method whose name and JSDoc imply it returns a derived view. The `return` statement makes it look like a new array is produced.  
**Estimated time:** 10–14 min  
**Why this difficulty:** `sort()` returns the same (mutated) array, so `return objects.sort(...)` looks like it returns a new value. You also need to understand that the HTTP interceptor passes `s.scannerObjects` by reference, meaning the adapter is sorting the live simulation state.

---

### EX-08 — Not really private
**Files:** `src/app/core/adapters/weapon.adapter.ts`, `src/app/app.config.ts`  
**Topic:** TypeScript `private` is compile-time only  
**Symptom:** The Weapon module never reports overheating, even at extreme temperatures.  
**Hint:** The threshold field is overwritten externally. Look in `app.config.ts` for code that runs after adapter startup. Ask yourself whether `window.__SHIP_CONFIG__` ever exists.  
**Difficulty:** ⭐⭐⭐ — The bypass is wrapped in a `calibrateWeapon()` function that reads from `window.__SHIP_CONFIG__` — a config object that never exists. The fallback value (`99_999`) looks like a legitimate maximum-safe default.  
**Estimated time:** 12–18 min  
**Why this difficulty:** The code reads like standard environment-config initialisation. You must recognise that (a) `__SHIP_CONFIG__` is never defined, so the fallback always wins; (b) 99,999 K is not a real limit; and (c) TypeScript's `private` keyword is no barrier to `(x as any)['field'] = val`.

---

### EX-09 — Bad use of Angular Signals
**File:** `src/app/features/dashboard/dashboard.component.ts`  
**Topic:** Angular `effect()` and reactive dependencies  
**Symptom:** The "IN FAULT" badge never appears even when multiple modules show OFFLINE or errors. Meanwhile `openIssueCount()` next to it updates correctly.  
**Hint:** Compare how `openIssueCount` and `criticalCount` get their reactive data — one reads from a `Signal`, the other does not.  
**Difficulty:** ⭐⭐⭐ — A working `computed` signal (`openIssueCount`) sits right next to the broken one. Both use signals idiomatically, but their *data sources* have different reactive types.  
**Estimated time:** 15–20 min  
**Why this difficulty:** The contrast with the working signal makes it tempting to assume `criticalCount` is also reactive. You need to recognise that `this.modules` is a plain array — not a `Signal` — so `effect()` has no dependency to track. The fix requires converting `modules` to a `signal<ModuleSummary[]>` and updating all its reads and writes throughout the component.

---

### EX-10 — Bad use of Promises
**File:** `src/app/core/adapters/syslog.adapter.ts`  
**Topic:** Unhandled Promise rejection  
**Symptom:** The System Log module connects initially but goes **OFFLINE** after a minute or two.  
**Hint:** The batch-size check is extracted into `checkBatchSize()`. Ask whether it's possible for that method to prevent `emit()` from being called — and whether the caller would know if it did.  
**Difficulty:** ⭐⭐ — `BATCH_LIMIT = 10` and `checkBatchSize()` look like sensible engineering. The actual problem (that the async function's rejection is silently swallowed) requires understanding the outer `handleResponse` call site.  
**Estimated time:** 10–14 min  
**Why this difficulty:** The named constant and dedicated validation method make the batch limit look intentional. The module also works initially (log starts empty), making the failure feel intermittent. You must connect `handleResponse` not awaiting `processEntries` to the silent rejection once the limit is exceeded.

---

### EX-11 — Unexpected state / growing array
**File:** `src/app/core/adapters/hull.adapter.ts`  
**Topic:** Persistent state that diverges from reality  
**Symptom:** After hull damage is repaired, the Hull module continues to show elevated (or worsening) severity. Effective integrity drifts downward over time even when the hull is undamaged.  
**Hint:** Read the class JSDoc — does "structural fatigue" actually make sense as a feature? Check whether `damageLedger` ever shrinks.  
**Difficulty:** ⭐⭐ — The JSDoc explicitly frames the accumulating ledger as a deliberate physics model ("micro-fractures … residual stress"). Students must decide whether this is a legitimate feature or a bug masquerading as one.  
**Estimated time:** 10–15 min  
**Why this difficulty:** The JSDoc explanation is physically plausible, the `FATIGUE_SCALE` constant looks like a tuning parameter, and the `effectiveIntegrity` formula is mathematically coherent. To spot the bug you need to understand the simulation's damage lifecycle: once `status === 'fixed'`, damages are removed from the data entirely — the adapter's ledger should follow suit, not retain them forever.

---

### EX-12 — Different data than expected (field swap)
**File:** `src/app/core/adapters/base.adapter.ts`  
**Topic:** Incorrect field assignment that passes type checking  
**Symptom:** All modules connect and appear to function, but **no module ever shows a fault** even when real hardware problems occur. The event-type names visible in the module detail view look like severity strings.  
**Hint:** The swap is inside `buildEvent()`, a private helper that `emit()` delegates to. The comment there describes a "wire convention" — read it critically.  
**Difficulty:** ⭐⭐⭐ — The bug is one method call below `emit()`, hidden inside a plausible "wire format" comment that makes the transposed assignments look intentional.  
**Estimated time:** 15–20 min  
**Why this difficulty:** The JSDoc says "display label → eventType, priority code → severity" — which sounds like a legitimate serialisation convention. The `as Severity` cast is the silent tell: if the assignment were correct, no cast would be needed. Fixing EX-12 reveals the symptoms of EX-04, EX-05, EX-06, and EX-11 simultaneously.

---

## Notes on interdependencies

- **EX-12 (base adapter swap)** suppresses the visible symptoms of EX-04, EX-05, EX-06, and EX-11 because `event.severity` in `applyEvent()` never matches `'error'` or `'critical'`. Fix EX-12 last (or first, if you want to see everything break at once).
- **EX-01 (drive)** and **EX-02 (generator)** cause immediate/near-immediate offline status, so their symptoms are visible regardless of EX-12.
- **EX-03 (comms)** and **EX-10 (syslog)** take up to 30 s to go offline after startup.

## Resetting state

Use the **RESET ALL ERRORS** button on the dashboard overview to clear accumulated error counters between experiments. To fully reset simulation state (ship name, damage history, death count) clear `localStorage` in the browser DevTools.
