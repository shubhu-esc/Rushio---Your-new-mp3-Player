import { useEffect, useRef } from 'react';
import { WALLPAPER_ACCEPT_ATTR } from '../utils/mediaSupport';
import { CloseIcon, KoiIcon, SettingsIcon } from './Icons';
import type { AppInfo, MigrationResult } from '../storage/storageService';
import { SpotifySettings } from './SpotifySettings';
import { TraySetting } from './TraySetting';
import { PlaybackSettings } from './PlaybackSettings';
import './SettingsModal.css';

export type ThemeId = 'koi-amber' | 'deep-moss' | 'crimson-slate';
export type ContrastMode = 'standard' | 'high';
export type Density = 'compact' | 'comfortable';

export type Preferences = {
  themeId: ThemeId;
  contrastMode: ContrastMode;
  stillOverride: boolean | null;
  wallpaperDimming: number;
  panelOpacity: number;
  density: Density;
  accentColor?: string | null;
  vinylColor?: string | null;
};

export interface WallpaperStatus {
  fileName: string | null;
  kind: 'image' | 'video' | null;
}

export interface SettingsModalProps {
  open: boolean;
  isElectron: boolean;
  themeId: ThemeId;
  stillBackground: boolean;
  prefersReducedMotion: boolean;
  contrastMode: ContrastMode;
  wallpaperDimming: number;
  panelOpacity: number;
  density: Density;
  accentColor: string | null;
  vinylColor: string | null;
  wallpaper: WallpaperStatus | null;
  wallpaperBusy: boolean;
  wallpaperError: string | null;
  migrationProgress: { current: number; total: number; fileName: string } | null;
  migrationResult: MigrationResult | null;
  appInfo: AppInfo | null;
  exportStatus: string | null;
  canExport: boolean;
  onChooseLibraryFolder: () => void;
  onOpenLibraryFolder: () => void;
  onClose: () => void;
  onSelectTheme: (theme: ThemeId) => void;
  onToggleStillBackground: (still: boolean) => void;
  onSelectContrast: (mode: ContrastMode) => void;
  onUpdatePreferences: (patch: Partial<Preferences>) => void;
  onSelectWallpaperFile: (file: File) => void;
  onPickWallpaper: () => void;
  onRestoreDefaultWallpaper: () => void;
  onExportBrowserLibrary: () => Promise<void>;
  onImportBrowserLibrary: () => void;
  onCancelMigration: () => void;
  onDismissMigrationResult: () => void;
}

const THEME_OPTIONS: Array<{
  id: ThemeId;
  name: string;
  description: string;
  swatch: string;
}> = [
  {
    id: 'koi-amber',
    name: 'Koi Amber',
    description: 'Warm mossy pond with amber highlights',
    swatch: '#eb9338',
  },
  {
    id: 'deep-moss',
    name: 'Deep Jade',
    description: 'Cool underwater teal & soft mint accents',
    swatch: '#5cd6b2',
  },
  {
    id: 'crimson-slate',
    name: 'Crimson Vinyl',
    description: 'Dark slate glass with red vinyl accents',
    swatch: '#f25c54',
  },
];

export function SettingsModal({
  open,
  isElectron,
  themeId,
  stillBackground,
  prefersReducedMotion,
  contrastMode,
  wallpaperDimming,
  panelOpacity,
  density,
  accentColor,
  vinylColor,
  wallpaper,
  wallpaperBusy,
  wallpaperError,
  onClose,
  onSelectTheme,
  onToggleStillBackground,
  onSelectContrast,
  onUpdatePreferences,
  onSelectWallpaperFile,
  onPickWallpaper,
  onRestoreDefaultWallpaper,
  onExportBrowserLibrary,
  onImportBrowserLibrary,
  migrationProgress,
  migrationResult,
  onCancelMigration,
  onDismissMigrationResult,
  appInfo,
  exportStatus,
  canExport,
  onChooseLibraryFolder,
  onOpenLibraryFolder,
}: SettingsModalProps) {
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;


  return (
    <div
      className="settings-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className="settings-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
      >
        <div className="settings-header">
          <div className="settings-title-wrap">
            <SettingsIcon size={18} />
            <h2 id="settings-modal-title">Valor Settings</h2>
          </div>
          <button
            type="button"
            className="settings-close-btn"
            onClick={onClose}
            aria-label="Close settings"
          >
            <CloseIcon size={16} />
          </button>
        </div>

        <div className="settings-body">
          {isElectron && appInfo && (
            <section className="settings-group">
              <h3>Media Folder &amp; Data</h3>
              <p className="settings-hint">
                Imported music is copied into <strong>Music</strong> and wallpapers into{' '}
                <strong>Wallpapers</strong> inside this folder. Changing it applies to new imports;
                files already copied stay where they are.
              </p>
              <div className="settings-wallpaper-box">
                <div className="settings-wallpaper-status">
                  <strong className="settings-path" title={appInfo.libraryFolder}>{appInfo.libraryFolder}</strong>
                  <span>
                    {appInfo.libraryFolder === appInfo.defaultLibraryFolder
                      ? 'Default location'
                      : `Default: ${appInfo.defaultLibraryFolder}`}
                  </span>
                </div>
                <div className="settings-wallpaper-actions">
                  <button type="button" className="settings-btn-primary" onClick={onChooseLibraryFolder}>
                    Change Folder…
                  </button>
                  <button type="button" className="settings-btn-secondary" onClick={onOpenLibraryFolder}>
                    Open
                  </button>
                </div>
              </div>
              <p className="settings-hint settings-path">
                Database &amp; settings: {appInfo.databasePath}
                <br />
                Artwork cache (safe to delete, rebuilt automatically): {appInfo.coverCacheFolder}
              </p>
            </section>
          )}

          <section className="settings-group">
            <h3>Local Wallpaper</h3>
            <p className="settings-hint">
              Choose a local image or a muted, looping video as the Valor background.{' '}
              {isElectron
                ? "Valor copies it into the Wallpapers folder inside its media folder, so it keeps working if the original is moved. The original is never changed."
                : 'The browser version keeps a copy in this browser\'s storage.'}
            </p>
            <div className="settings-wallpaper-box">
              <div className="settings-wallpaper-status">
                <strong>
                  {wallpaper?.fileName ? wallpaper.fileName : 'Default Koi Pond'}
                </strong>
                <span>
                  {wallpaper?.fileName
                    ? `Active local ${wallpaper.kind ?? 'media'} wallpaper`
                    : 'Built-in procedural pond backdrop'}
                </span>
              </div>

              <div className="settings-wallpaper-actions">
                {isElectron ? (
                  <>
                    <button
                      type="button"
                      className="settings-btn-primary"
                      disabled={wallpaperBusy || !!migrationProgress}
                      onClick={onPickWallpaper}
                    >
                      {wallpaperBusy ? 'Loading...' : 'Choose Wallpaper'}
                    </button>
                  </>
                ) : (
                  <>
                    <input
                      ref={wallpaperInputRef}
                      type="file"
                      accept={WALLPAPER_ACCEPT_ATTR}
                      className="sr-only-input"
                      aria-label="Choose local wallpaper file"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) {
                          onSelectWallpaperFile(file);
                        }
                      }}
                    />
                    <button
                      type="button"
                      className="settings-btn-primary"
                      disabled={wallpaperBusy || !!migrationProgress}
                      onClick={() => wallpaperInputRef.current?.click()}
                    >
                      {wallpaperBusy ? 'Loading...' : 'Choose Wallpaper'}
                    </button>
                  </>
                )}
                {wallpaper?.fileName && (
                  <button
                    type="button"
                    className="settings-btn-secondary"
                    disabled={wallpaperBusy || !!migrationProgress}
                    onClick={onRestoreDefaultWallpaper}
                  >
                    Restore Default
                  </button>
                )}
              </div>
            </div>

            {wallpaperError && (
              <p className="settings-error-text" role="alert">
                {wallpaperError}
              </p>
            )}
          </section>

          <section className="settings-group">
            <h3>Theme Variables</h3>
            <p className="settings-hint">
              Powered by CSS custom properties so themes can be extended later.
            </p>
            <div className="settings-theme-grid">
              {THEME_OPTIONS.map((option) => {
                const selected = option.id === themeId;
                return (
                  <button
                    key={option.id}
                    type="button"
                    className={`settings-theme-card ${selected ? 'is-selected' : ''}`}
                    onClick={() => onSelectTheme(option.id)}
                    aria-pressed={selected}
                  >
                    <span
                      className="settings-theme-swatch"
                      style={{ background: option.swatch }}
                    />
                    <span className="settings-theme-text">
                      <strong>{option.name}</strong>
                      <small>{option.description}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section className="settings-group">
            <h3>Appearance</h3>
            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <span>Wallpaper dimming</span>
                </div>
                <p className="settings-hint">
                  Darkens the scrim behind panels when a custom wallpaper is active.
                </p>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                value={wallpaperDimming}
                onChange={(e) =>
                  onUpdatePreferences({ wallpaperDimming: Number(e.target.value) })
                }
                aria-label="Wallpaper dimming"
                className="settings-range"
              />
              <span className="settings-range-value">{wallpaperDimming}%</span>
            </div>

            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <span>Panel opacity</span>
                </div>
                <p className="settings-hint">
                  Opacity of translucent panels across the app.
                </p>
              </div>
              <input
                type="range"
                min={40}
                max={100}
                step={5}
                value={panelOpacity}
                onChange={(e) =>
                  onUpdatePreferences({ panelOpacity: Number(e.target.value) })
                }
                aria-label="Panel opacity"
                className="settings-range"
              />
              <span className="settings-range-value">{panelOpacity}%</span>
            </div>

            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <span>Density</span>
                </div>
                <p className="settings-hint">
                  Comfortable spacing by default; compact fits more on screen.
                </p>
              </div>
              <button
                type="button"
                className={`settings-density-btn ${
                  density === 'compact' ? 'is-active' : ''
                }`}
                onClick={() =>
                  onUpdatePreferences({
                    density: density === 'compact' ? 'comfortable' : 'compact',
                  })
                }
                aria-pressed={density === 'compact'}
              >
                Compact
              </button>
              <button
                type="button"
                className={`settings-density-btn ${
                  density === 'comfortable' ? 'is-active' : ''
                }`}
                onClick={() =>
                  onUpdatePreferences({
                    density: density === 'comfortable' ? 'compact' : 'comfortable',
                  })
                }
                aria-pressed={density === 'comfortable'}
              >
                Comfortable
              </button>
            </div>

            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <span>Accent color</span>
                </div>
                <p className="settings-hint">
                  Warms up buttons and highlights across the app.
                </p>
              </div>
              <input
                type="color"
                value={accentColor ?? '#eb9338'}
                onChange={(e) => onUpdatePreferences({ accentColor: e.target.value })}
                aria-label="Accent color"
                className="settings-color"
              />
              <button
                type="button"
                className="settings-btn-secondary"
                onClick={() => onUpdatePreferences({ accentColor: null })}
              >
                Reset to theme
              </button>
            </div>

            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <span>Vinyl color</span>
                </div>
                <p className="settings-hint">Color of the spinning record.</p>
              </div>
              <input
                type="color"
                value={vinylColor ?? '#1a1a1a'}
                onChange={(e) => onUpdatePreferences({ vinylColor: e.target.value })}
                aria-label="Vinyl color"
                className="settings-color"
              />
              <button
                type="button"
                className="settings-btn-secondary"
                onClick={() => onUpdatePreferences({ vinylColor: null })}
              >
                Reset to black
              </button>
            </div>
          </section>

          <section className="settings-group">
            <h3>Motion &amp; Still Fallback</h3>
            <div className="settings-row">
              <div className="settings-row-info">
                <div className="settings-row-label">
                  <KoiIcon size={16} />
                  <span>Still-background mode</span>
                </div>
                <p className="settings-hint">
                  {prefersReducedMotion
                    ? 'OS reduced-motion is enabled; still mode is active automatically.'
                    : 'Pauses video wallpapers or switches the default pond to a static backdrop.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={stillBackground}
                className={`settings-switch ${stillBackground ? 'is-on' : ''}`}
                onClick={() => onToggleStillBackground(!stillBackground)}
              >
                <span className="settings-switch-thumb" />
              </button>
            </div>
          </section>

          <section className="settings-group">
            <h3>Readability &amp; Contrast</h3>
            <div className="settings-segmented">
              <button
                type="button"
                className={contrastMode === 'standard' ? 'is-active' : ''}
                onClick={() => onSelectContrast('standard')}
              >
                Standard Translucent
              </button>
              <button
                type="button"
                className={contrastMode === 'high' ? 'is-active' : ''}
                onClick={() => onSelectContrast('high')}
              >
                High Contrast Panels
              </button>
            </div>
          </section>

          {isElectron && <PlaybackSettings />}

          {isElectron && (
            <section className="settings-group">
              <h3>Window</h3>
              <TraySetting />
            </section>
          )}

          {isElectron && <SpotifySettings />}

          <section className="settings-group">
            <h3>Keyboard Shortcuts</h3>
            <p className="settings-hint">Shortcuts are ignored while you type in a text field. Windows media keys (play/pause, next, previous) also work.</p>
            <dl className="settings-shortcuts">
              <dt>Space</dt><dd>Play / pause</dd>
              <dt>← / →</dt><dd>Seek back / forward 5 seconds</dd>
              <dt>Ctrl + ← / →</dt><dd>Previous / next track</dd>
              <dt>Ctrl + ↑ / ↓</dt><dd>Volume up / down 5%</dd>
              <dt>Ctrl + F or /</dt><dd>Focus search</dd>
              <dt>Esc</dt><dd>Close menus and Now Playing</dd>
            </dl>
          </section>

          <section className="settings-group">
            <h3>Library Migration (Browser → Desktop)</h3>
            {!isElectron ? (
              <>
                <p className="settings-hint">
                  Step 1 of 2: export this browser library to a folder. The export holds your
                  tracks, cover art, wallpaper and preferences. Nothing in this browser is changed
                  or deleted.
                </p>
                <div className="settings-migration-box">
                  <button
                    type="button"
                    className="settings-btn-primary"
                    disabled={!canExport}
                    onClick={() => void onExportBrowserLibrary()}
                  >
                    Export Browser Library…
                  </button>
                </div>
                {!canExport && (
                  <p className="settings-error-text" role="alert">
                    This browser cannot save folders. Open Valor in a current Chrome or Edge to
                    export. Your library stays here until you do.
                  </p>
                )}
                {exportStatus && (
                  <p className="settings-hint" role="status" aria-live="polite">
                    {exportStatus}
                  </p>
                )}
              </>
            ) : (
              <>
                <p className="settings-hint">
                  Step 2 of 2: choose a folder made by &quot;Export Browser Library&quot; in the
                  browser version. Valor asks you to confirm the destination, copies the media into
                  its media folder and skips tracks it already has. You can run it again safely;
                  the browser version and its data are never touched.
                </p>
                <div className="settings-migration-box">
                  <button
                    type="button"
                    className="settings-btn-primary"
                    disabled={!!migrationProgress}
                    onClick={onImportBrowserLibrary}
                  >
                    Import Browser Export…
                  </button>
                </div>
              </>
            )}

            {migrationProgress && (
              <div className="import-progress-banner" role="status" aria-live="polite">
                <div className="import-progress-top">
                  <span>
                    Migrating {migrationProgress.current} of {migrationProgress.total}:{' '}
                    <strong>{migrationProgress.fileName}</strong>
                  </span>
                  <button
                    type="button"
                    className="import-cancel-btn"
                    onClick={onCancelMigration}
                    aria-label="Cancel migration"
                  >
                    Cancel
                  </button>
                </div>
                <div className="import-progress-bar">
                  <div
                    className="import-progress-fill"
                    style={{
                      width: `${migrationProgress.total > 0 ? Math.round((migrationProgress.current / migrationProgress.total) * 100) : 0}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {migrationResult && (
              <div
                className={`prototype-banner ${migrationResult.complete ? '' : 'is-error'}`}
                role={migrationResult.complete ? 'status' : 'alert'}
              >
                <div className="prototype-banner-body">
                  <span>
                    {migrationResult.complete
                      ? 'Migration complete. '
                      : migrationResult.cancelled
                        ? 'Migration cancelled. It is NOT complete; run it again to finish (already copied tracks are skipped). '
                        : 'Migration finished with problems. It is NOT complete; the browser version still has everything. '}
                    {migrationResult.imported} of {migrationResult.total} imported,{' '}
                    {migrationResult.duplicates} already in the library, {migrationResult.failed}{' '}
                    failed.
                    {migrationResult.wallpaper ? ' Wallpaper restored.' : ''}
                    {migrationResult.preferences ? ' Preferences restored.' : ''}
                  </span>
                  {migrationResult.errors.length > 0 && (
                    <ul className="prototype-banner-details">
                      {migrationResult.errors.slice(0, 6).map((e) => (
                        <li key={e}>{e}</li>
                      ))}
                    </ul>
                  )}
                </div>
                <button type="button" onClick={onDismissMigrationResult} aria-label="Dismiss message">
                  <CloseIcon size={14} />
                </button>
              </div>
            )}
          </section>

          <div className="settings-prototype-note">
            <strong>Local-only storage:</strong> nothing is uploaded. Original music and wallpaper
            files are never modified, moved or deleted by Valor.{' '}
            {isElectron
              ? 'Valor works on its own copies in the media folder above. Removing a track only removes the library entry unless you also choose to delete Valor\'s copy.'
              : "This browser version stores its library in the browser's IndexedDB on this device."}
          </div>
        </div>
      </div>
    </div>
  );
}
