import {
  discardPeriodicTasks,
  fakeAsync,
  TestBed,
  tick,
} from '@angular/core/testing';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { Subject } from 'rxjs';
import { I18nService } from '../i18n/i18n.service';
import { ToastService } from '../../shared/services/toast.service';
import { PwaUpdateService } from './pwa-update.service';

describe('PwaUpdateService', () => {
  let versionUpdates: Subject<VersionReadyEvent>;
  const toast = jasmine.createSpyObj<ToastService>('ToastService', ['info', 'error', 'show']);
  const swUpdate: {
    isEnabled: boolean;
    versionUpdates: Subject<VersionReadyEvent>;
    checkForUpdate: jasmine.Spy;
    activateUpdate: jasmine.Spy;
  } = {
    isEnabled: true,
    versionUpdates: new Subject<VersionReadyEvent>(),
    checkForUpdate: jasmine.createSpy('checkForUpdate'),
    activateUpdate: jasmine.createSpy('activateUpdate'),
  };

  beforeEach(() => {
    versionUpdates = new Subject<VersionReadyEvent>();
    swUpdate.versionUpdates = versionUpdates;
    swUpdate.checkForUpdate.calls.reset();
    swUpdate.checkForUpdate.and.resolveTo(false);
    swUpdate.activateUpdate.calls.reset();
    swUpdate.activateUpdate.and.resolveTo(undefined);
    toast.show.calls.reset();
    TestBed.configureTestingModule({
      providers: [
        { provide: SwUpdate, useValue: swUpdate },
        { provide: ToastService, useValue: toast },
        { provide: I18nService, useValue: { t: (key: string) => key } },
      ],
    });
  });

  it('initializes background checks only once', fakeAsync(() => {
    const service = TestBed.inject(PwaUpdateService);
    service.online.set(true);
    const checkForUpdate = spyOn(
      service as unknown as { checkForUpdate(): Promise<void> },
      'checkForUpdate',
    ).and.resolveTo();

    service.init();
    service.init();
    tick(8000);

    expect(checkForUpdate).toHaveBeenCalledTimes(1);
    discardPeriodicTasks();
  }));

  it('does not check for updates while offline', async () => {
    const service = TestBed.inject(PwaUpdateService);
    service.online.set(false);

    await (service as unknown as { checkForUpdate(): Promise<void> }).checkForUpdate();

    expect(swUpdate.checkForUpdate).not.toHaveBeenCalled();
  });

  it('shows a success toast and reloads when a new version is ready', fakeAsync(() => {
    const service = TestBed.inject(PwaUpdateService);
    const reloadPage = spyOn(
      service as unknown as { reloadPage(): void },
      'reloadPage',
    );
    service.init();
    versionUpdates.next({
      type: 'VERSION_READY',
      currentVersion: { hash: 'old' },
      latestVersion: { hash: 'new' },
    });
    expect(toast.show).toHaveBeenCalledWith('updatingApp', 'success', 6500);
    tick(5000);
    tick(0);
    expect(reloadPage).toHaveBeenCalled();
    discardPeriodicTasks();
  }));

  it('shows a success toast when a background check finds an update', fakeAsync(() => {
    swUpdate.checkForUpdate.and.resolveTo(true);
    const service = TestBed.inject(PwaUpdateService);
    service.online.set(true);
    spyOn(
      service as unknown as { forceServiceWorkerCheck(): Promise<void> },
      'forceServiceWorkerCheck',
    ).and.resolveTo();
    const reloadPage = spyOn(
      service as unknown as { reloadPage(): void },
      'reloadPage',
    );
    void (service as unknown as { checkForUpdate(): Promise<void> }).checkForUpdate();
    tick();
    expect(toast.show).toHaveBeenCalledWith('updatingApp', 'success', 6500);
    tick(5000);
    tick(0);
    expect(reloadPage).toHaveBeenCalled();
  }));
});
