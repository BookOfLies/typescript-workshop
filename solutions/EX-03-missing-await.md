# EX-03 — Missing await

**File:** `src/app/core/adapters/comms.adapter.ts`  
**Topic:** `async`/`await`, unhandled Promise rejections

## What the bug does

The rejection is buried three async levels deep:

```typescript
// Level 1 — no await here (the bug entry point)
protected handleResponse(data: CommsData): void {
  this._lastReceivedAt = Date.now();
  this.processChannels(data); // ← not awaited
}

// Level 2 — correctly awaited
private async processChannels(data: CommsData): Promise<void> {
  await this.validateSecurityProtocol(data.channels); // ← await is correct
  const lowSignal = data.channels.some(c => c.active && c.signalStrength < 30);
  this.emit('COMMS_UPDATE', data, lowSignal ? 'warning' : 'info');
}

// Level 3 — correctly awaited
private async validateSecurityProtocol(channels: CommsChannel[]): Promise<void> {
  const secured = channels.filter(c => c.encrypted); // always finds Fleet Command
  if (secured.length > 0) {
    const ok = await this.performHandshake(secured[0].id); // ← await is correct
    if (!ok) throw new Error('Comms security handshake failed');
  }
}

// Level 4 — always returns false (key store not implemented)
private async performHandshake(channelId: string): Promise<boolean> {
  return Promise.resolve(false); // ← handshake always fails
}
```

Three problems chain together:

1. **Handshake always fails:** `performHandshake` returns `false` (key store not wired up).
2. **Always throws:** `validateSecurityProtocol` sees at least one encrypted channel (Fleet Command), calls the handshake, gets `false`, and throws.
3. **Not awaited at entry:** `handleResponse` calls `processChannels` without `await` or `.catch()`. The rejection propagates up through levels 4 → 3 → 2 and then escapes as an unhandled rejection. `emit()` is **never called**.

Because `handleResponse` never throws (the rejection escapes asynchronously), the RxJS subscription stays alive but produces no events. The module eventually goes offline via stale detection.

## The fix

Add `await` and handle the rejection:

```typescript
protected async handleResponse(data: CommsData): Promise<void> {
  try {
    await this.processChannels(data);
  } catch {
    // Graceful degradation: emit with a warning instead of going silent
    this.emit('COMMS_UPDATE', data, 'warning');
  }
}

private async processChannels(data: CommsData): Promise<void> {
  const encrypted = data.channels.filter(c => c.encrypted && c.active);
  if (encrypted.length > 0) {
    // Only reject for *active* encrypted channels
    await Promise.reject(new Error('Decryption key expired'));
  }
  const lowSignal = data.channels.some(c => c.active && c.signalStrength < 30);
  this.emit('COMMS_UPDATE', data, lowSignal ? 'warning' : 'info');
}
```

Or simplify by making `handleResponse` async from the start and removing the separate private method.

## Async/await lesson

- Calling an `async` function without `await` returns a `Promise` immediately. The async body runs asynchronously; any error is an unhandled rejection.
- `handleResponse` is called inside `.subscribe(data => this.handleResponse(data))`. The subscribe callback is synchronous — it fires, `processChannels()` is scheduled, and the subscription continues to the next emission. The rejection arrives later on a microtask queue with no handler.
- Always `await` calls to async functions, or explicitly `.catch()` the returned Promise if fire-and-forget is intentional.
