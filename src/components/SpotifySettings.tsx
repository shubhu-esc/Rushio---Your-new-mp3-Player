import { useEffect, useState } from 'react';
import {
  cancelSpotifyConnect,
  connectSpotify,
  disconnectSpotify,
  getSpotifyStatus,
  type SpotifyStatus,
} from '../storage/storageService';

/** Settings → Spotify account (optional): connect once to download whole playlists. */
export function SpotifySettings() {
  const [status, setStatus] = useState<SpotifyStatus | null>(null);
  const [clientId, setClientId] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    void getSpotifyStatus().then((s) => {
      setStatus(s);
      setClientId(s.clientId);
    });
  }, []);

  const connect = async () => {
    setBusy(true);
    setMessage({ tone: 'info', text: 'Approve Valor in the browser window that just opened…' });
    try {
      const s = await connectSpotify(clientId.trim());
      setStatus(s);
      setMessage({ tone: 'info', text: `Connected as ${s.account}. Whole playlists will now be downloaded.` });
    } catch (err) {
      setMessage({ tone: 'error', text: (err instanceof Error ? err.message : String(err)).replace(/^Error invoking remote method '[^']+': (Error: )?/, '') });
    } finally {
      setBusy(false);
    }
  };

  if (!status) return null;
  const validId = /^[0-9a-f]{32}$/i.test(clientId.trim());

  return (
    <section className="settings-group">
      <h3>Spotify Account (optional)</h3>
      <p className="settings-hint">
        Without an account, Spotify shares only the first 100 songs of a playlist. Connecting lets <strong>From Spotify</strong> read
        whole public playlists, and your own private ones. Valor only reads song lists; it never plays or downloads audio from Spotify,
        and Spotify-owned editorial playlists stay limited to 100.
      </p>
      {status.connected ? (
        <div className="settings-row">
          <span className="settings-hint">
            Connected as <strong>{status.account}</strong>
          </span>
          <button
            type="button"
            className="settings-btn-secondary"
            onClick={() => void disconnectSpotify().then((s) => { setStatus(s); setMessage(null); })}
          >
            Disconnect
          </button>
        </div>
      ) : (
        <>
          <ol className="settings-steps">
            <li>
              Open <strong>developer.spotify.com/dashboard</strong>, sign in, and choose <strong>Create app</strong>. The app owner needs Spotify Premium (a Spotify rule).
            </li>
            <li>
              Add this exact <strong>Redirect URI</strong>: <code className="settings-path">{status.redirectUri}</code>
            </li>
            <li>Tick <strong>Web API</strong>, save, then copy the app’s <strong>Client ID</strong> here. No client secret is needed.</li>
          </ol>
          <div className="settings-row">
            <input
              className="settings-text-input"
              value={clientId}
              onChange={(e) => setClientId(e.target.value)}
              placeholder="Client ID (32 characters)"
              aria-label="Spotify Client ID"
              spellCheck={false}
              disabled={busy}
            />
            {busy ? (
              <button type="button" className="settings-btn-secondary" onClick={() => void cancelSpotifyConnect()}>
                Cancel
              </button>
            ) : (
              <button type="button" className="settings-btn-primary" disabled={!validId} onClick={() => void connect()}>
                Connect Spotify
              </button>
            )}
          </div>
        </>
      )}
      {message && (
        <p className={message.tone === "error" ? "settings-error-text" : "settings-hint"} role="status">
          {message.text}
        </p>
      )}
    </section>
  );
}
