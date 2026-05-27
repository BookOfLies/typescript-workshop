# EX-10 — Bad use of Promises

**File:** `src/app/core/adapters/syslog.adapter.ts`  
**Topic:** Unhandled Promise rejection, fire-and-forget async

## What the bug does

The batch check is extracted into its own method, with the entry limit presented as a design decision:

```typescript
private static readonly BATCH_LIMIT = 10;

protected handleResponse(data: SyslogData): void {
  this.processEntries(data); // ← async, not awaited, no .catch()
}

private async processEntries(data: SyslogData): Promise<void> {
  await this.checkBatchSize(data); // ← correctly awaited (inner chain is fine)
  const hasError = data.entries.some(e => e.level === 'error' || e.level === 'critical');
  this.emit('SYSLOG_UPDATE', data, hasError ? 'error' : 'info');
}

private async checkBatchSize(data: SyslogData): Promise<void> {
  if (data.entries.length > SyslogAdapter.BATCH_LIMIT) {
    return Promise.reject(new Error(`Batch limit exceeded`)); // ← rejection
  }
}
```

At startup the syslog has few entries, so `emit()` is called and the module connects. As the simulation runs (engine warnings, hull impacts, meteor events) the log fills quickly. Once it exceeds 10 entries, `processEntries` always returns a rejected Promise.

Because `handleResponse` does not `await` the call and does not attach `.catch()`, the rejection is silently swallowed — no exception propagates to the RxJS `subscribe` callback, so the subscription stays alive, but `emit()` is **never called**. After 30 s of silence the stale detector marks the module offline.

The symptom is delayed (works fine at first, then gradually stops), making it harder to connect the cause and effect.

## The fix

Always `await` async calls in an async context and handle rejections:

```typescript
protected handleResponse(data: SyslogData): void {
  this.processEntries(data).catch(err => {
    console.warn('[SyslogAdapter] processEntries failed:', err);
    // Fallback: emit the raw data anyway so the module stays connected
    const hasError = data.entries.some(e => e.level === 'error' || e.level === 'critical');
    this.emit('SYSLOG_UPDATE', data, hasError ? 'error' : 'info');
  });
}
```

Or remove the artificial entry limit and simplify:

```typescript
protected handleResponse(data: SyslogData): void {
  const hasError = data.entries.some(e => e.level === 'error' || e.level === 'critical');
  this.emit('SYSLOG_UPDATE', data, hasError ? 'error' : 'info');
}
```

## Promises lesson

Three ways to handle a Promise-returning function:

```typescript
// 1. Await in an async context (best for sequential async logic)
async fn() {
  try {
    await doAsync();
  } catch (e) { /* handle */ }
}

// 2. Chain .catch() (fire-and-forget with error handling)
doAsync().catch(e => { /* handle */ });

// 3. Assign the Promise and check later (unusual)
const p = doAsync();
await p; // somewhere later
```

**Never** call an async function and discard the Promise without `.catch()`:

```typescript
doAsync(); // ← rejected Promise becomes unhandled rejection — swallowed silently
```

Unhandled rejections in modern Node.js terminate the process. In browsers they log a warning and are silently ignored — which is exactly what makes them dangerous: the code "works" until it doesn't, and there's no visible error.
