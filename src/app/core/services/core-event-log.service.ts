import { Injectable } from '@angular/core';
import { Subject, Observable } from 'rxjs';
import { filter, shareReplay } from 'rxjs/operators';
import { CoreEvent, ModuleId } from '../models/event.model';

const MAX_LOG = 2000;

@Injectable({ providedIn: 'root' })
export class CoreEventLogService {
  private subject = new Subject<CoreEvent>();

  /** Hot observable of all events. */
  readonly all$: Observable<CoreEvent> = this.subject.asObservable();

  private _log: CoreEvent[] = [];

  emit(event: CoreEvent): void {
    this._log.push(event);
    if (this._log.length > MAX_LOG) this._log.shift();
    this.subject.next(event);
  }

  /** Observable filtered to a single module. */
  module$(id: ModuleId): Observable<CoreEvent> {
    return this.all$.pipe(filter(e => e.module === id));
  }

  /** Snapshot of all recorded events (optionally filtered). */
  snapshot(id?: ModuleId): CoreEvent[] {
    return id ? this._log.filter(e => e.module === id) : [...this._log];
  }

  /** Latest event for a given module, or undefined. */
  latest<T = unknown>(id: ModuleId): CoreEvent<T> | undefined {
    for (let i = this._log.length - 1; i >= 0; i--) {
      if (this._log[i].module === id) return this._log[i] as CoreEvent<T>;
    }
    return undefined;
  }
}
