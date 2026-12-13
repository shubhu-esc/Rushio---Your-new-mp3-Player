import { useEffect, useState } from 'react';
import { getCloseToTray, setCloseToTray } from '../storage/storageService';

/** Settings → "Close minimizes to tray" (off by default). Quit in the tray menu always exits fully. */
export function TraySetting() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void getCloseToTray().then(setOn);
  }, []);
  return (
    <div className="settings-row">
      <div className="settings-row-info">
        <div className="settings-row-label">
          <span>Close minimizes to tray</span>
        </div>
        <p className="settings-hint">
          Closing the window keeps Valor playing in the notification area. Right-click the tray icon for play/pause, next
          and Quit, which stops playback and exits.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Close minimizes to tray"
        className={`settings-switch ${on ? 'is-on' : ''}`}
        onClick={() => void setCloseToTray(!on).then(setOn)}
      >
        <span className="settings-switch-thumb" />
      </button>
    </div>
  );
}
