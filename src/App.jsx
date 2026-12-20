import { useEffect, useMemo, useRef, useState } from 'react';

/* ---------------- helpers ---------------- */
const load = (key, fallback) => {
  try {
    const v = localStorage.getItem(key);
    return v ? JSON.parse(v) : fallback;
  } catch {
    return fallback;
  }
};
const save = (key, value) => localStorage.setItem(key, JSON.stringify(value));
const onlyDigits = (s) => String(s || '').replace(/\D/g, '');

// Build full international number from country code + local number
function fullNumber(cc, raw) {
  const t = String(raw || '').trim();
  if (t.startsWith('+')) return onlyDigits(t);
  const d = onlyDigits(t).replace(/^0+/, '');
  return d.length <= 10 ? onlyDigits(cc) + d : d;
}

// SMS segments: 160 chars (GSM) / 70 chars (Unicode, e.g. emoji, Hindi, Kannada)
function smsInfo(text) {
  const unicode = /[^\x00-\x7F]/.test(text);
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  const len = [...text].length;
  const parts = len === 0 ? 0 : len <= single ? 1 : Math.ceil(len / multi);
  const limit = parts <= 1 ? single : parts * multi;
  return { len, parts, left: limit - len, unicode };
}

const fmtNum = (n) => (n ? '+' + n : '');
function timeAgo(iso) {
  const s = Math.floor((Date.now() - new Date(iso)) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

/* ---------------- icons ---------------- */
const paths = {
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7z',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  check: 'M20 6 9 17l-5-5',
  x: 'M18 6 6 18M6 6l12 12',
  alert: 'M12 9v4M12 17h.01M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM21 21l-4.35-4.35',
  eye: 'M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  eyeOff:
    'M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19M1 1l22 22',
  retry: 'M1 4v6h6M3.51 15a9 9 0 1 0 2.13-9.36L1 10',
  copy: 'M20 9h-9a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2-2v-9a2 2 0 0 0-2-2zM5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1',
  trash: 'M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2m3 0v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6',
  msg: 'M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z',
  wifi: 'M5 12.55a11 11 0 0 1 14.08 0M1.42 9a16 16 0 0 1 21.16 0M8.53 16.11a6 6 0 0 1 6.95 0M12 20h.01',
  cloud: 'M18 10h-1.26A8 8 0 1 0 9 20h9a5 5 0 0 0 0-10z',
  back: 'M19 12H5M12 19l-7-7 7-7',
  chevronRight: 'M9 18l6-6-6-6',
  plus: 'M12 5v14M5 12h14',
};
function Icon({ name, size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

/* ---------------- app ---------------- */
const DEFAULT_GW = { enabled: true, mode: 'local', address: '', username: '', password: '', simNumber: '' };

export default function App() {
  const [gateway, setGateway] = useState(() => ({ ...DEFAULT_GW, ...load('gateway', {}) }));
  const [cc, setCc] = useState(() => load('cc', '91'));
  const [receiver, setReceiver] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [history, setHistory] = useState(() => load('history4', []));
  const [drawer, setDrawer] = useState(() => !load('gateway', null)?.username);
  const [toasts, setToasts] = useState([]);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [openCustomer, setOpenCustomer] = useState(null);
  const [replyText, setReplyText] = useState('');
  const [composeOpen, setComposeOpen] = useState(false);
  const [appVersion, setAppVersion] = useState('0.0.1');
  const [updateInfo, setUpdateInfo] = useState(null);
  const [updateState, setUpdateState] = useState(null); // { stage, percent, error }
  const msgRef = useRef(null);

  useEffect(() => save('gateway', gateway), [gateway]);
  useEffect(() => save('cc', cc), [cc]);
  useEffect(() => save('history4', history), [history]);

  async function checkUpdates(manual = false) {
    if (!window.desktopApi?.checkUpdate) return;
    try {
      const res = await window.desktopApi.checkUpdate();
      if (res?.currentVersion) setAppVersion(res.currentVersion);
      if (res?.ok && res.available) {
        setUpdateInfo(res);
        setUpdateState(null);
      } else if (manual) {
        toast(res?.ok ? 'success' : 'error', res?.ok ? `You are on the latest version (v${res.currentVersion}).` : res?.error || 'Could not check for updates.');
      }
    } catch (err) {
      if (manual) toast('error', err.message);
    }
  }

  async function startUpdate() {
    if (!updateInfo?.downloadUrl || !window.desktopApi?.installUpdate) return;
    setUpdateState({ stage: 'downloading', percent: 0, error: '' });
    const unsub = window.desktopApi.onUpdateProgress?.((p) =>
      setUpdateState((s) => ({ ...(s || {}), ...p }))
    );
    try {
      const res = await window.desktopApi.installUpdate(updateInfo.downloadUrl);
      if (res && !res.ok) throw new Error(res.error || 'Update failed');
    } catch (err) {
      setUpdateState({ stage: 'error', percent: 0, error: err.message });
    } finally {
      unsub?.();
    }
  }

  useEffect(() => {
    if (!window.desktopApi?.getVersion) return;
    window.desktopApi.getVersion().then((v) => v && setAppVersion(v)).catch(() => {});
    checkUpdates(false);
  }, []);

  const configured =
    gateway.username && gateway.password && (gateway.mode === 'cloud' || gateway.address);

  const toast = (type, text) => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t, { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  };

  const recents = useMemo(() => {
    const seen = new Set();
    return history.filter((h) => !seen.has(h.to) && seen.add(h.to)).slice(0, 6).map((h) => h.to);
  }, [history]);

  const filtered = history.filter((h) => {
    if (filter === 'sent' && !h.ok) return false;
    if (filter === 'failed' && h.ok) return false;
    const q = query.trim().toLowerCase();
    return !q || h.to.includes(onlyDigits(q) || '#') || h.message.toLowerCase().includes(q);
  });

  const threads = useMemo(() => {
    const map = new Map();
    for (const h of filtered) {
      if (!map.has(h.to)) map.set(h.to, []);
      map.get(h.to).push(h);
    }
    return [...map.entries()].map(([toNum, msgs]) => ({ to: toNum, msgs, latest: msgs[0] }));
  }, [filtered]);

  const info = smsInfo(message);
  const to = fullNumber(cc, receiver);
  const canSend = configured && to.length >= 10 && message.trim() && !sending;

  async function send(target = to, text = message) {
    if (!configured) {
      setDrawer(true);
      return toast('error', 'Connect your Android phone first.');
    }
    if (target.length < 10) return toast('error', 'Enter a valid receiver number.');
    if (!text.trim()) return toast('error', 'Message cannot be empty.');

    setSending(true);
    const entry = { id: Date.now(), from: onlyDigits(gateway.simNumber), to: target, message: text, at: new Date().toISOString() };
    try {
      const payload = { to: target, message: text, gateway: { ...gateway, enabled: true } };
      let data;
      if (window.desktopApi?.sendSms) {
        data = await window.desktopApi.sendSms(payload);
        if (!data?.ok) throw new Error(data?.error || 'Desktop send failed');
      } else {
        const res = await fetch('/api/send', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        data = await res.json().catch(() => ({}));
        if (!res.ok || !data.ok) throw new Error(data.error || `Server error (HTTP ${res.status})`);
      }
      setHistory((h) => [{ ...entry, ok: true }, ...h].slice(0, 200));
      toast('success', `Message sent to ${fmtNum(target)}`);
      if (target === to) {
        setReceiver('');
        setMessage('');
        setComposeOpen(false);
      }
    } catch (err) {
      setHistory((h) => [{ ...entry, ok: false, error: err.message }, ...h].slice(0, 200));
      toast('error', err.message);
    } finally {
      setSending(false);
    }
  }

  const reuse = (h) => {
    setReceiver(h.to.startsWith(onlyDigits(cc)) ? h.to.slice(onlyDigits(cc).length) : '+' + h.to);
    setMessage(h.message);
    msgRef.current?.focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const activeThread = openCustomer ? threads.find((t) => t.to === openCustomer) : null;

  return (
    <div className="shell">
      {/* ---------- top bar ---------- */}
      <header className="topbar">
        <div className="brand">
          <div className="logo"><Icon name="msg" size={18} /></div>
          <div>
            <strong>Messenger</strong>
            <span>SMS Console</span>
          </div>
        </div>
        <div className="top-actions">
          <button className={`status-pill ${configured ? 'ok' : 'warn'}`} onClick={() => setDrawer(true)}>
            <span className="dot" />
            {configured ? `Device ${gateway.mode === 'cloud' ? '(Cloud)' : '(Local)'}` : 'Not connected'}
          </button>
          <button className="icon-btn" onClick={() => setDrawer(true)} title="Connection settings">
            <Icon name="settings" />
          </button>
        </div>
      </header>

      <main className="content">
        <div className="page-head">
          <div>
            <h1>Send a message</h1>
            <p>Messages are delivered as standard SMS from your connected Android device.</p>
          </div>
        </div>

        {!configured && (
          <div className="banner">
            <Icon name="alert" />
            <div>
              <strong>No device connected.</strong> Set up the free SMS Gateway app on your Android phone to start sending.
            </div>
            <button className="btn btn-primary btn-sm" onClick={() => setDrawer(true)}>Connect device</button>
          </div>
        )}

        <div className="grid">
          {/* ---------- activity (left) ---------- */}
          <section className="panel activity">
            {activeThread ? (
              <div className="thread-view">
                <div className="thread-topbar">
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setOpenCustomer(null)}
                    aria-label="Back to activity"
                    title="Back"
                  >
                    <Icon name="back" size={18} />
                  </button>
                  <strong className="thread-title">{fmtNum(activeThread.to)}</strong>
                  <span className="count-pill thread-count">
                    {activeThread.msgs.length} {activeThread.msgs.length === 1 ? 'msg' : 'msgs'}
                  </span>
                </div>

                <div className="chat-msgs">
                  {[...activeThread.msgs].reverse().map((m) => (
                    <div key={m.id || m.at} className={`bubble-row`}>
                      <div className={`bubble ${m.ok ? 'sent' : 'fail'}`}>
                        <p>{m.message}</p>
                        {m.error && <p className="bubble-err">{m.error}</p>}
                        <div className="bubble-meta">
                          <time title={new Date(m.at).toLocaleString()}>
                            {new Date(m.at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                          </time>
                          {m.ok ? (
                            <span className="bubble-tick" title="Sent">✓</span>
                          ) : (
                            <button
                              type="button"
                              className="bubble-retry"
                              onClick={() => send(m.to, m.message)}
                              disabled={sending}
                            >
                              Failed · Retry
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <form
                  className="chat-input"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!replyText.trim() || sending) return;
                    const txt = replyText;
                    setReplyText('');
                    await send(activeThread.to, txt);
                  }}
                >
                  <input
                    placeholder={`Message ${fmtNum(activeThread.to)}…`}
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                  />
                  <button type="submit" className="btn btn-primary btn-sm" disabled={!replyText.trim() || sending}>
                    <Icon name="send" size={15} />
                  </button>
                </form>
              </div>
            ) : (
              <>
                <div className="panel-head">
                  <h2>Activity</h2>
                  {history.length > 0 && (
                    <button className="btn btn-ghost btn-sm" onClick={() => confirm('Clear all activity?') && setHistory([])}>
                      <Icon name="trash" size={14} /> Clear
                    </button>
                  )}
                </div>

                <div className="toolbar">
                  <div className="search">
                    <Icon name="search" size={16} />
                    <input placeholder="Search number or text" value={query} onChange={(e) => setQuery(e.target.value)} />
                  </div>
                  <div className="segmented">
                    {['all', 'sent', 'failed'].map((f) => (
                      <button key={f} className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>
                        {f[0].toUpperCase() + f.slice(1)}
                      </button>
                    ))}
                  </div>
                </div>

                {threads.length === 0 ? (
                  <div className="empty">
                    <div className="empty-icon"><Icon name="msg" size={22} /></div>
                    <strong>{history.length ? 'No matching messages' : 'No messages yet'}</strong>
                    <span>{history.length ? 'Try a different search or filter.' : 'Messages you send will appear here.'}</span>
                  </div>
                ) : (
                  <ul className="log">
                    {threads.map((t) => {
                      const h = t.latest;
                      return (
                        <li key={t.to} className="thread">
                          <button
                            type="button"
                            className="thread-head"
                            onClick={() => setOpenCustomer(t.to)}
                          >
                            <div className={`avatar ${h.ok ? 'ok' : 'fail'}`}>
                              <Icon name={h.ok ? 'check' : 'x'} size={14} />
                            </div>
                            <div className="log-body">
                              <div className="log-top">
                                <strong>{fmtNum(t.to)}</strong>
                                <span className={`badge ${h.ok ? 'ok' : 'fail'}`}>{h.ok ? 'Sent' : 'Failed'}</span>
                                <span className="count-pill">{t.msgs.length} {t.msgs.length === 1 ? 'msg' : 'msgs'}</span>
                                <time title={new Date(h.at).toLocaleString()}>{timeAgo(h.at)}</time>
                                <span className="chevron">
                                  <Icon name="chevronRight" size={16} />
                                </span>
                              </div>
                              <p className="thread-preview">{h.message}</p>
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
          </section>

          {/* ---------- compose (right on desktop, popup on mobile) ---------- */}
          {composeOpen && (
            <div className="compose-backdrop" onClick={() => setComposeOpen(false)} />
          )}
          <section className={`panel compose ${composeOpen ? 'modal-open' : ''}`}>
            <div className="panel-head">
              <h2>Compose</h2>
              <span className="muted small compose-shortcut">Ctrl + Enter to send</span>
              <button
                type="button"
                className="icon-btn compose-close"
                onClick={() => setComposeOpen(false)}
                aria-label="Close"
              >
                <Icon name="x" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                send();
              }}
            >
              <label className="field-label" htmlFor="to">Recipient</label>
              <div className="phone-input">
                <div className="cc-box">
                  +<input aria-label="Country code" value={cc} maxLength={4}
                    onChange={(e) => setCc(onlyDigits(e.target.value))} />
                </div>
                <input id="to" type="tel" inputMode="tel" placeholder="Mobile number"
                  value={receiver} onChange={(e) => setReceiver(e.target.value)} autoComplete="off" />
              </div>

              {recents.length > 0 && (
                <div className="chips">
                  <span className="muted small">Recent:</span>
                  {recents.map((r) => (
                    <button type="button" key={r} className="chip"
                      onClick={() => setReceiver(r.startsWith(onlyDigits(cc)) ? r.slice(onlyDigits(cc).length) : '+' + r)}>
                      {fmtNum(r)}
                    </button>
                  ))}
                </div>
              )}

              <label className="field-label" htmlFor="msg">Message</label>
              <textarea id="msg" ref={msgRef} rows={7} placeholder="Write your message…"
                value={message} onChange={(e) => setMessage(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                    e.preventDefault();
                    send();
                  }
                }} />
              <div className="counter">
                <span>{info.unicode && <em className="tag-soft">Unicode</em>}</span>
                <span>
                  {info.len} chars · {info.parts || 0} SMS · {info.left} left
                </span>
              </div>

              <div className="compose-foot">
                <div className="from muted small">
                  <Icon name="phone" size={14} />
                  From: {gateway.simNumber ? fmtNum(fullNumber(cc, gateway.simNumber)) : 'your device SIM'}
                </div>
                <button type="submit" className="btn btn-primary" disabled={!canSend}>
                  {sending ? <span className="spinner" /> : <Icon name="send" size={16} />}
                  {sending ? 'Sending…' : 'Send message'}
                </button>
              </div>
            </form>
          </section>
        </div>
      </main>

      {/* ---------- mobile + button ---------- */}
      {!composeOpen && !activeThread && (
        <button
          type="button"
          className="fab"
          onClick={() => setComposeOpen(true)}
          aria-label="New message"
          title="New message"
        >
          <Icon name="plus" size={24} />
        </button>
      )}

      {/* ---------- connection drawer ---------- */}
      {drawer && (
        <ConnectionDrawer
          gateway={gateway}
          setGateway={setGateway}
          onClose={() => setDrawer(false)}
          configured={configured}
          appVersion={appVersion}
          onCheckUpdates={() => checkUpdates(true)}
        />
      )}

      {/* ---------- update popup ---------- */}
      {updateInfo?.available && (
        <UpdateModal
          info={updateInfo}
          state={updateState}
          onUpdate={startUpdate}
          onClose={() => !updateState && setUpdateInfo(null)}
        />
      )}

      {/* ---------- toasts ---------- */}
      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <Icon name={t.type === 'success' ? 'check' : 'alert'} size={16} />
            <span>{t.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ---------------- update modal ---------------- */
function UpdateModal({ info, state, onUpdate, onClose }) {
  const busy = state && state.stage !== 'error';
  const label =
    state?.stage === 'downloading'
      ? `Downloading update… ${state.percent || 0}%`
      : state?.stage === 'extracting'
      ? 'Installing update…'
      : state?.stage === 'restarting'
      ? 'Restarting Message Sender…'
      : '';

  return (
    <div className="compose-backdrop" style={{ display: 'block', zIndex: 55 }}>
      <div className="update-modal" role="dialog" aria-label="Software update">
        <div className="panel-head">
          <h2>Update Available</h2>
          {!busy && (
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
              <Icon name="x" />
            </button>
          )}
        </div>
        <p className="muted small" style={{ margin: '0 0 12px' }}>
          A new version of <strong>Message Sender</strong> is ready: <strong>v{info.latestVersion}</strong> (current: v{info.currentVersion}).
        </p>
        {info.releaseNotes && <p className="update-notes">{info.releaseNotes}</p>}

        {busy && (
          <div className="update-progress">
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${state.percent || 5}%` }} />
            </div>
            <span className="muted small">{label}</span>
          </div>
        )}

        {state?.stage === 'error' && <p className="err" style={{ margin: '10px 0 0' }}>{state.error}</p>}

        <div className="update-actions">
          {!busy && (
            <button type="button" className="btn btn-ghost" onClick={onClose}>
              Later
            </button>
          )}
          <button type="button" className="btn btn-primary" onClick={onUpdate} disabled={busy}>
            {busy ? <span className="spinner" /> : <Icon name="retry" size={16} />}
            {state?.stage === 'error' ? 'Retry update' : busy ? 'Updating…' : 'Update now'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------------- connection drawer ---------------- */
function ConnectionDrawer({ gateway, setGateway, onClose, configured, appVersion, onCheckUpdates }) {
  const [showPass, setShowPass] = useState(false);
  const set = (k, v) => setGateway((g) => ({ ...g, [k]: v }));

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="drawer" role="dialog" aria-label="Device connection">
        <div className="drawer-head">
          <div>
            <h2>Device connection</h2>
            <p className="muted small">Send free SMS through your own Android phone.</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>

        <div className="drawer-body">
          <div className="setup">
            <div className="step"><span>1</span><p>Install <b>SMS Gateway for Android</b> from <a href="https://sms-gate.app" target="_blank" rel="noreferrer">sms-gate.app</a>.</p></div>
            <div className="step"><span>2</span><p>Allow <b>SMS permission</b>, turn on <b>Local Server</b> and tap <b>Online</b>.</p></div>
            <div className="step"><span>3</span><p>Enter the address, username and password shown in the app.</p></div>
          </div>

          <label className="field-label">Connection type</label>
          <div className="mode-cards">
            <button type="button" className={gateway.mode === 'local' ? 'active' : ''} onClick={() => set('mode', 'local')}>
              <Icon name="wifi" />
              <strong>Local network</strong>
              <span>Phone & PC on same Wi-Fi</span>
            </button>
            <button type="button" className={gateway.mode === 'cloud' ? 'active' : ''} onClick={() => set('mode', 'cloud')}>
              <Icon name="cloud" />
              <strong>Cloud</strong>
              <span>Works from anywhere</span>
            </button>
          </div>

          {gateway.mode === 'local' && (
            <>
              <label className="field-label" htmlFor="gw-ip">Device address</label>
              <input id="gw-ip" placeholder="192.168.1.5:8080" value={gateway.address}
                onChange={(e) => set('address', e.target.value)} />
            </>
          )}

          <label className="field-label" htmlFor="gw-user">Username</label>
          <input id="gw-user" value={gateway.username} autoComplete="off"
            onChange={(e) => set('username', e.target.value)} />

          <label className="field-label" htmlFor="gw-pass">Password</label>
          <div className="pass-wrap">
            <input id="gw-pass" type={showPass ? 'text' : 'password'} value={gateway.password}
              autoComplete="off" onChange={(e) => set('password', e.target.value)} />
            <button type="button" className="eye" onClick={() => setShowPass((s) => !s)}
              aria-label={showPass ? 'Hide password' : 'Show password'}>
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={16} />
            </button>
          </div>

          <label className="field-label" htmlFor="gw-sim">
            SIM number <span className="muted">(optional, for display)</span>
          </label>
          <input id="gw-sim" type="tel" placeholder="9945849196" value={gateway.simNumber}
            onChange={(e) => set('simNumber', e.target.value)} />

          <p className="note">Credentials are stored only in this browser.</p>
          {window.desktopApi?.checkUpdate && (
            <div className="update-row">
              <span className="muted small">Desktop app v{appVersion}</span>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onCheckUpdates}>
                Check for updates
              </button>
            </div>
          )}
        </div>

        <div className="drawer-foot">
          <span className={`status-inline ${configured ? 'ok' : 'warn'}`}>
            <span className="dot" /> {configured ? 'Ready to send' : 'Incomplete'}
          </span>
          <button className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </aside>
    </div>
  );
}
