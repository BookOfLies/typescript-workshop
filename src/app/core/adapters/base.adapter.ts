import { HttpClient } from '@angular/common/http';
import { EMPTY, interval } from 'rxjs';
import { catchError, startWith, switchMap } from 'rxjs/operators';
import { CoreEventLogService } from '../services/core-event-log.service';
import { CoreEvent, ModuleId, Severity } from '../models/event.model';

/**
 * Base class for all module adapters.
 *
 * @typeParam TRaw  — the shape of the JSON returned by the HTTP endpoint.
 * @typeParam TEmit — the enriched domain model emitted to the event log.
 *                    Defaults to TRaw when no mapping step is needed.
 *
 * Subclasses implement handleResponse(data: TRaw) which receives the raw
 * HTTP response, applies mapResponse() to produce TEmit, then calls emit().
 */
export abstract class BaseAdapter<TRaw, TEmit = TRaw> {
  protected abstract readonly moduleId: ModuleId;
  protected abstract readonly pollMs: number;
  protected abstract readonly apiUrl: string;

  constructor(
    protected http: HttpClient,
    protected eventLog: CoreEventLogService,
  ) {}

  start(): void {
    interval(this.pollMs)
      .pipe(
        startWith(0),
        switchMap(() =>
          this.http.get<TRaw>(this.apiUrl).pipe(catchError(() => EMPTY)),
        ),
      )
      .subscribe(data => this.handleResponse(data));
  }

  protected abstract handleResponse(data: TRaw): void;

  protected emit(eventType: string, data: TEmit, severity: Severity = 'info'): void {
    this.eventLog.emit(this.buildEvent(eventType, data, severity) as CoreEvent);
  }

  private buildEvent(eventType: string, data: TEmit, severity: Severity): CoreEvent<TEmit> {
    // TODO [EX-12]
    return {
      id: crypto.randomUUID(),
      timestamp: Date.now(),
      module: this.moduleId,
      eventType: severity,             // display label
      severity: eventType as Severity, // priority code
      data,
    };
  }
}
