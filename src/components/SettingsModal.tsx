import { useEffect, useRef } from 'react';
import { WALLPAPER_ACCEPT_ATTR } from '../utils/mediaSupport';
import { CloseIcon, KoiIcon, SettingsIcon } from './Icons';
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
  wallpaper: WallpaperStatus | null;
  wallpaperBusy: boolean;
  wallpaperError: string | null;
  migrationProgress: { current: number; total: number; fileName: string } | null;
  migrationResult: {
    imported: number;
    duplicates: number;
    failed: number;
    wallpaper: boolean;
    preferences: boolean;
  } | null;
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

const STORAGE_LOCATION = {
  browser: "browser's IndexedDB on this device",
  electron: 'local database under Valor app data (no media blobs)',
};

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
}: SettingsModalProps) {
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);

  const handleExportBrowser = async () => {
    await onExportBrowserLibrary();
  };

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
            <h2 id="settings-modal-title">Valor Appearance &amp; Background</h2>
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
          <section className="settings-group">
            <h3>Local Wallpaper</h3>
            <p className="settings-hint">
              Choose a local image or muted looping video as the Valor background. The wallpaper
              file is not copied or modified; Valor reads it from its original location.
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

          <section className="settings-group">
            <h3>Library Migration (Browser → Desktop)</h3>
            <p className="settings-hint">
              Move an existing Valor browser library into this desktop app. The export contains
              tracks, cover art, wallpaper, and preferences. Media blobs are copied into a folder
              you choose; the browser copy is never touched or deleted.
            </p>
            <div className="settings-migration-box">
              {!isElectron && migrationProgress === null && (
                <>
                  <button
                    type="button"
                    className="settings-btn-primary"
                    disabled={!!migrationResult}
                    onClick={() => void handleExportBrowser()}
                  >
                    {migrationResult ? 'Export ready' : 'Export Browser Library'}
                  </button>
                  <p className="settings-hint">
                    Downloads a JSON export of your browser library. Import that file in the Valor
                    desktop app.
                  </p>
                </>
              )}
              {isElectron && migrationProgress === null && (
                <>
                  <button
                    type="button"
                    className="settings-btn-primary"
                    disabled={!!migrationResult}
                    onClick={onImportBrowserLibrary}
                  >
                    {migrationResult ? 'Import again' : 'Import from Browser Export'}
                  </button>
                  <p className="settings-hint">
                    Choose the exported JSON file, then a destination folder for the media copies.
                  </p>
                </>
              )}
            </div>

            {migrationProgress && (
              <div className="import-progress-banner" role="status" aria-live="polite">
                <div className="import-progress-top">
                  <span>
                    Importing {migrationProgress.current} of {migrationProgress.total}:{' '}
                    <strong>{migrationProgress.fileName}</strong>
                  </span>
                  <span>
                    {Math.round(
                      (migrationProgress.current / migrationProgress.total) * 100,
                    )}%
                  </span>
                  <button
                    type="button"
                    className="import-cancel-btn"
                    onClick={onCancelMigration}
                    aria-label="Cancel import"
                  >
                    Cancel
                  </button>
                </div>
                <div className="import-progress-bar">
                  <div
                    className="import-progress-fill"
                    style={{
                      width: `${Math.round(
                        (migrationProgress.current / migrationProgress.total) * 100,
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {migrationResult && (
              <div className="prototype-banner" role="status">
                <div className="prototype-banner-body">
                  <span>
                    Migration finished: {migrationResult.imported} imported,{' '}
                    {migrationResult.duplicates} duplicate(s) skipped,{migrationResult.failed}
                    failed. {migrationResult.wallpaper ? 'Wallpaper restored.' : ''}{' '}
                    {migrationResult.preferences ? 'Preferences restored.' : ''}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={onDismissMigrationResult}
                  aria-label="Dismiss message"
                >
                  <CloseIcon size={14} />
                </button>
              </div>
            )}
          </section>

          <div className="settings-prototype-note">
            <strong>Local-Only Storage:</strong> Imported tracks, album art, wallpapers, and
            preferences stay on this device. Original music files are never modified, moved, or
            deleted by Valor. Removing a track only removes its library entry.
            {` Storage: ${STORAGE_LOCATION[isElectron ? 'electron' : 'browser']}.`}
          </div>
        </div>
      </div>
    </div>
  );
}
