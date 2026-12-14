import { useEffect, useState } from 'react';
import { getCloseToTray, setCloseToTray } from '../storage/storageService';

/** Settings → "Tray controls" (off by default). Closing the window always quits Valor. */
export function TraySetting() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    void getCloseToTray().then(setOn);
  }, []);
  return (
    <div className="settings-row">
      <div className="settings-row-info">
        <div className="settings-row-label">
          <span>Tray controls</span>
        </div>
        <p className="settings-hint">
          Shows a Valor icon in the notification area while the app is open. Right-click it for play/pause and next.
          Closing the window always quits Valor. Press F11 for fullscreen.
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Tray controls"
        className={`settings-switch ${on ? 'is-on' : ''}`}
        onClick={() => void setCloseToTray(!on).then(setOn)}
      >
        <span className="settings-switch-thumb" />
      </button>
    </div>
  );
}
