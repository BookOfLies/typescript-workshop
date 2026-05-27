# EX-02 — Bad use of RxJS: `take(1)`

**File:** `src/app/core/adapters/generator.adapter.ts`  
**Topic:** RxJS operator pipeline — stream completion

## What the bug does

```typescript
override start(): void {
  interval(this.pollMs)
    .pipe(
      startWith(0),
      switchMap(() =>
        this.http.get<GeneratorData>(this.apiUrl).pipe(catchError(() => EMPTY)),
      ),
      take(1),   // ← completes the outer stream after exactly one emission
    )
    .subscribe(data => this.handleResponse(data));
}
```

`take(1)` is placed **after** `switchMap`, on the outer stream. It completes the observable after the very first value reaches that point. The generator module receives one API response, emits one event, then the subscription ends. No further polling ever happens.

After 30 seconds without an event, the stale-module detector marks the generator as OFFLINE and creates an engineer todo.

## The fix

Remove `take(1)`, restoring the base class's polling behaviour:

```typescript
// Option A: remove the override entirely and let BaseAdapter.start() handle it
// Option B: keep the override but remove take(1)
override start(): void {
  interval(this.pollMs)
    .pipe(
      startWith(0),
      switchMap(() =>
        this.http.get<GeneratorData>(this.apiUrl).pipe(catchError(() => EMPTY)),
      ),
    )
    .subscribe(data => this.handleResponse(data));
}
```

## RxJS lesson

`take(n)` is a *completion operator* — it completes the source observable after `n` emissions. Placing it after `switchMap` on an infinite polling stream means only the first `n` HTTP responses are processed. Common confusions:

- `take(1)` inside `.pipe(catchError(() => EMPTY))` — fine, limits retries on the inner observable
- `take(1)` on the **outer** `interval`-based stream — terminates polling forever

If you want to automatically unsubscribe after use, use `takeUntilDestroyed()` (Angular) or `takeUntil(destroy$)` (manual) rather than `take(1)`.
