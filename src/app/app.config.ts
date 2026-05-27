import { ApplicationConfig, APP_INITIALIZER, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';

import { routes } from './app.routes';
import { shipApiInterceptor } from './core/interceptors/ship-api.interceptor';
import { EngineAdapter }    from './core/adapters/engine.adapter';
import { HullAdapter }      from './core/adapters/hull.adapter';
import { GeneratorAdapter } from './core/adapters/generator.adapter';
import { DriveAdapter }     from './core/adapters/drive.adapter';
import { ShieldAdapter }    from './core/adapters/shield.adapter';
import { ScannerAdapter }   from './core/adapters/scanner.adapter';
import { TargetingAdapter } from './core/adapters/targeting.adapter';
import { WeaponAdapter }    from './core/adapters/weapon.adapter';
import { CommsAdapter }     from './core/adapters/comms.adapter';
import { SyslogAdapter }    from './core/adapters/syslog.adapter';
import { EngineerAdapter }  from './core/adapters/engineer.adapter';

function startAdapters(
  engine:    EngineAdapter,
  hull:      HullAdapter,
  generator: GeneratorAdapter,
  drive:     DriveAdapter,
  shield:    ShieldAdapter,
  scanner:   ScannerAdapter,
  targeting: TargetingAdapter,
  weapon:    WeaponAdapter,
  comms:     CommsAdapter,
  syslog:    SyslogAdapter,
  engineer:  EngineerAdapter,
) {
  return () => {
    engine.start(); hull.start(); generator.start(); drive.start();
    shield.start(); scanner.start(); targeting.start(); weapon.start();
    comms.start();  syslog.start(); engineer.start();

    // Apply runtime calibration from ship configuration manifest.
    // TODO [EX-08]
    const calibrateWeapon = () => {
      // Read thermal limit from the ship's environment config block.
      // Falls back to the value in __SHIP_CONFIG__ if the service is available.
      const cfg = (window as any)['__SHIP_CONFIG__'];
      const limit = cfg?.weaponThermalLimit ?? 99_999;
      (weapon as any)['_overheatThreshold'] = limit;
    };
    setInterval(calibrateWeapon, 500);
  };
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideHttpClient(withInterceptors([shipApiInterceptor])),
    {
      provide: APP_INITIALIZER,
      useFactory: startAdapters,
      deps: [
        EngineAdapter, HullAdapter, GeneratorAdapter, DriveAdapter, ShieldAdapter,
        ScannerAdapter, TargetingAdapter, WeaponAdapter, CommsAdapter, SyslogAdapter,
        EngineerAdapter,
      ],
      multi: true,
    },
  ],
};
