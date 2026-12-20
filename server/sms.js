// Server-side SMS sending. Runs in Node only (never in the browser),
// so your API keys stay secret.

function digits(n) {
  return String(n || '').replace(/\D/g, '');
}

async function sendFast2SMS(env, { to, message }) {
  if (!env.FAST2SMS_API_KEY) throw new Error('FAST2SMS_API_KEY is missing in .env');
  // Fast2SMS expects 10-digit Indian numbers
  const number = digits(to).slice(-10);
  const res = await fetch('https://www.fast2sms.com/dev/bulkV2', {
    method: 'POST',
    headers: {
      authorization: env.FAST2SMS_API_KEY,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      route: 'q',
      message,
      language: 'english',
      flash: 0,
      numbers: number,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.return !== true) {
    const msg = Array.isArray(data.message) ? data.message.join(', ') : data.message;
    throw new Error(msg || `Fast2SMS error (HTTP ${res.status})`);
  }
  return { id: data.request_id, provider: 'fast2sms' };
}

async function sendTwilio(env, { from, to, message }) {
  const sid = env.TWILIO_ACCOUNT_SID;
  const token = env.TWILIO_AUTH_TOKEN;
  if (!sid || !token) throw new Error('TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN missing in .env');
  const fromNumber = from ? '+' + digits(from) : env.TWILIO_FROM_NUMBER;
  if (!fromNumber) throw new Error('No sender number (set TWILIO_FROM_NUMBER in .env)');

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ From: fromNumber, To: '+' + digits(to), Body: message }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.message || `Twilio error (HTTP ${res.status})`);
  return { id: data.sid, provider: 'twilio' };
}

// FREE: your own Android phone running "SMS Gateway for Android" (https://sms-gate.app)
// The SMS is sent from the phone's own SIM card.
async function sendAndroid({ to, message, gateway }) {
  const { mode = 'local', address, username, password } = gateway || {};
  if (!username || !password) throw new Error('Enter the username and password shown in the SMS Gateway app');

  let url;
  if (mode === 'cloud') {
    url = 'https://api.sms-gate.app/3rdparty/v1/messages';
  } else {
    if (!address) throw new Error('Enter your phone\'s IP address shown in the SMS Gateway app');
    let base = address.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(base)) base = 'http://' + base;
    if (!/:\d+$/.test(base)) base += ':8080';
    url = base + '/message';
  }

  const auth = 'Basic ' + Buffer.from(`${username}:${password}`).toString('base64');
  const post = (body) =>
    fetch(url, {
      method: 'POST',
      headers: { Authorization: auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

  const phoneNumbers = ['+' + digits(to)];
  let res;
  try {
    res = await post({ textMessage: { text: message }, phoneNumbers });
    // Older app versions use the "message" field instead of "textMessage"
    if (res.status === 400) res = await post({ message, phoneNumbers });
  } catch (err) {
    throw new Error(
      mode === 'cloud'
        ? 'Could not reach sms-gate.app cloud: ' + err.message
        : `Could not reach your phone at ${url}. Is the app's Local Server ON and is the phone on the same Wi-Fi?`
    );
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) throw new Error('Wrong username or password (check the SMS Gateway app)');
  if (!res.ok) throw new Error(data.message || data.error || `Phone gateway error (HTTP ${res.status})`);
  return { id: data.id, provider: 'android', state: data.state };
}

export async function sendSms(env, payload) {
  const { to, message } = payload || {};
  if (digits(to).length < 10) throw new Error('Invalid receiver number');
  if (!message || !String(message).trim()) throw new Error('Message is empty');

  if (payload.gateway?.enabled) return sendAndroid(payload);

  const provider = (env.SMS_PROVIDER || 'fast2sms').toLowerCase();
  if (provider === 'twilio') return sendTwilio(env, payload);
  return sendFast2SMS(env, payload);
}

// Shared Node http handler for POST /api/send
export function createApiHandler(env) {
  return async (req, res, next) => {
    if (req.url !== '/api/send') return next ? next() : false;
    const reply = (status, body) => {
      res.statusCode = status;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return reply(405, { ok: false, error: 'Use POST' });

    let raw = '';
    for await (const chunk of req) raw += chunk;
    try {
      const result = await sendSms(env, JSON.parse(raw || '{}'));
      reply(200, { ok: true, ...result });
    } catch (err) {
      reply(400, { ok: false, error: err.message });
    }
    return true;
  };
}
