import { Injectable, inject, signal } from '@angular/core';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter, interval } from 'rxjs';
import { I18nService } from '../i18n/i18n.service';
import { ToastService } from '../../shared/services/toast.service';

const CHECK_INTERVAL_MS = 5 * 60 * 1000;
const RELOAD_DELAY_MS = 5000;
const INITIAL_CHECK_DELAY_MS = 8000;

@Injectable({
  providedIn: 'root',
})
export class PwaUpdateService {
  private readonly swUpdate = inject(SwUpdate);
  private readonly toast = inject(ToastService);
  private readonly i18n = inject(I18nService);
  private reloadScheduled = false;
  private reloading = false;
  private refreshInProgress = false;
  private initialized = false;
  readonly online = signal(typeof navigator === 'undefined' || navigator.onLine);
  readonly updateAvailable = signal(false);
  readonly lastCheckedAt = signal<Date | null>(null);

  init(): void {
    if (this.initialized) return;
    this.initialized = true;
    window.addEventListener('online', () => {
      this.online.set(true);
      void this.checkForUpdate();
    });
    window.addEventListener('offline', () => this.online.set(false));
    if (!this.swUpdate.isEnabled) {
      return;
    }
    interval(CHECK_INTERVAL_MS).subscribe(() => {
      void this.checkForUpdate();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.checkForUpdate();
      }
    });
    setTimeout(() => {
      void this.checkForUpdate();
    }, INITIAL_CHECK_DELAY_MS);
    this.swUpdate.versionUpdates
      .pipe(filter((event): event is VersionReadyEvent => event.type === 'VERSION_READY'))
      .subscribe(() => {
        this.notifyAndReload();
      });
  }

  async refreshApp(): Promise<void> {
    if (this.refreshInProgress) {
      return;
    }
    this.refreshInProgress = true;
    try {
      if (this.swUpdate.isEnabled) {
        await this.forceServiceWorkerCheck();
        const hasUpdate = await this.swUpdate.checkForUpdate();
        if (hasUpdate) {
          this.toast.show(this.i18n.t('updatingApp'), 'success', RELOAD_DELAY_MS);
          await this.activateAndReload();
          return;
        }
      }
      this.reloadPage();
    } catch {
      this.reloadPage();
    }
  }

  private async checkForUpdate(): Promise<void> {
    if (!this.swUpdate.isEnabled || !this.online()) {
      return;
    }
    try {
      await this.forceServiceWorkerCheck();
      const hasUpdate = await this.swUpdate.checkForUpdate();
      this.lastCheckedAt.set(new Date());
      if (hasUpdate) {
        this.notifyAndReload();
      }
    } catch {
      // Ignore transient network errors during background checks
    }
  }

  private async forceServiceWorkerCheck(): Promise<void> {
    if (!('serviceWorker' in navigator)) {
      return;
    }
    const registration = await navigator.serviceWorker.getRegistration('/');
    await registration?.update();
  }

  private notifyAndReload(): void {
    if (this.reloadScheduled) {
      return;
    }
    this.reloadScheduled = true;
    this.updateAvailable.set(true);
    this.toast.show(this.i18n.t('updatingApp'), 'success', RELOAD_DELAY_MS + 1500);
    setTimeout(() => {
      void this.activateAndReload();
    }, RELOAD_DELAY_MS);
  }

  private async activateAndReload(): Promise<void> {
    const fallbackReload = setTimeout(() => this.reloadPage(), 1500);
    try {
      await this.swUpdate.activateUpdate();
    } catch {
      // Reload even if activation fails so the new build is not stuck behind a waiting worker.
    } finally {
      clearTimeout(fallbackReload);
      this.reloadPage();
    }
  }

  private reloadPage(): void {
    if (this.reloading) {
      return;
    }
    this.reloading = true;
    location.reload();
  }
}
