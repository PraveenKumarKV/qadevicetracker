import { useEffect, useState } from 'react';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import { useAuth } from '../auth.jsx';
import { useToast } from './Toast.jsx';
import { get, post } from '../api.js';

const TITLES = {
  take: 'Take ',
  return: 'Return ',
  handover: 'Hand over ',
};

// Take, return and hand over all follow the same two steps:
// choose the details, then confirm with a 6 digit code.
// A return goes through an admin: the code goes to the admin, who reads it out once
// the device is in their hand. That way a device is never "returned" without anyone seeing it.
export default function ActionDialog({ kind, device, presetReceiver, onClose, onDone }) {
  const { user, config } = useAuth();
  const toast = useToast();
  const base = '/api/devices/' + device.id;

  // Admins check their own devices back in, so they go straight to the code.
  const selfReturn = kind === 'return' && user.role === 'admin';
  const [step, setStep] = useState(selfReturn ? 'code' : 'setup');
  const [purpose, setPurpose] = useState('office');
  const [people, setPeople] = useState([]);
  // When the holder picks someone from the waiting list, that person is already chosen.
  const [query, setQuery] = useState(presetReceiver ? presetReceiver.name : '');
  const [receiver, setReceiver] = useState(presetReceiver || null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    if (kind === 'handover') {
      get('/api/users')
        .then((r) => setPeople(r.users))
        .catch((e) => setError(e.message))
        .finally(() => setLoaded(true));
    }
    if (selfReturn) {
      sendCode();
    } else if (kind === 'return') {
      get('/api/admins')
        .then((r) => {
          setPeople(r.admins);
          if (r.admins.length === 1) setReceiver(r.admins[0]);
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoaded(true));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind]);

  async function sendCode() {
    setBusy(true);
    setError('');
    try {
      if (kind === 'take') await post(base + '/checkout/request');
      else if (kind === 'return') await post(base + '/return/request', selfReturn ? {} : { adminId: receiver.id });
      else await post(base + '/handover/request', { toUserId: receiver.id });
      setSent(true);
      setStep('code');
      setCode('');
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
  }

  async function confirm(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      if (kind === 'take') {
        await post(base + '/checkout/confirm', { code, purpose });
        toast(device.name + ' is yours. Return it here when you are done.');
      } else if (kind === 'return') {
        await post(base + '/return/confirm', selfReturn ? { code } : { code, adminId: receiver.id });
        toast(device.name + ' is back on the rack.' + (selfReturn ? '' : ' ' + receiver.name + ' took it in.'));
      } else {
        await post(base + '/handover/confirm', { code, toUserId: receiver.id });
        toast(device.name + ' now belongs to ' + receiver.name + '.');
      }
      onDone();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  const visiblePeople = people.filter((p) =>
    (p.name + ' ' + p.email).toLowerCase().includes(query.trim().toLowerCase())
  );

  let codeHelp;
  if (selfReturn) {
    codeHelp = 'We emailed a 6 digit code to ' + user.email + '. Enter it to put the device back on the rack.';
  } else if (kind === 'return' && receiver) {
    codeHelp =
      'We emailed a 6 digit code to ' + receiver.name + '. Give them the device, and they will read the code out to you. Enter it below.';
  } else if (kind === 'handover' && receiver) {
    codeHelp = 'We emailed a 6 digit code to ' + receiver.name + '. Ask them to read it out to you, then enter it below.';
  } else {
    codeHelp = 'We emailed a 6 digit code to ' + user.email + '. It works for 10 minutes.';
  }

  return (
    <Modal title={TITLES[kind] + device.name} onClose={onClose}>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {step === 'setup' && kind === 'take' && (
        <>
          <p style={{ marginBottom: 'var(--s4)' }}>Where will you use it?</p>
          <div className="choices">
            <button type="button" className="choice" aria-pressed={purpose === 'office'} onClick={() => setPurpose('office')}>
              <b>At the office</b>
              <span>You will use it here and put it back.</span>
            </button>
            <button type="button" className="choice" aria-pressed={purpose === 'home'} onClick={() => setPurpose('home')}>
              <b>Taking it home</b>
              <span>Return it as soon as you are back.</span>
            </button>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={sendCode} disabled={busy}>
              {busy ? 'Sending code' : 'Send me a code'}
            </button>
          </div>
        </>
      )}

      {step === 'setup' && kind === 'return' && (
        <>
          <p style={{ marginBottom: 'var(--s4)' }}>
            Give the device to an admin. They get the code and read it out to you once they have the device, so it is
            never lost between people.
          </p>
          <p className="field-label" style={{ marginBottom: 'var(--s2)', fontWeight: 500, fontSize: 14 }}>Which admin are you giving it to?</p>
          <div className="people">
            {loaded && people.length === 0 && (
              <p className="empty">No other admin has registered yet. Ask an admin to sign in to Device Rack once.</p>
            )}
            {people.map((p) => (
              <button
                type="button"
                key={p.id}
                className="person"
                aria-pressed={receiver && receiver.id === p.id}
                onClick={() => setReceiver(p)}
              >
                <Avatar name={p.name} />
                <span>
                  {p.name}
                  <small>{p.designation || p.email}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={sendCode} disabled={!receiver || busy}>
              {busy ? 'Sending code' : 'Send code to ' + (receiver ? receiver.name.split(' ')[0] : 'the admin')}
            </button>
          </div>
        </>
      )}

      {step === 'setup' && kind === 'handover' && (
        <>
          <div className="field">
            <label htmlFor="person-search">Who is getting it?</label>
            <input
              id="person-search"
              className="input"
              placeholder="Search by name or email"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              autoFocus
            />
            <span className="hint">Only people who have signed in to Device Rack appear here.</span>
          </div>
          <div className="people">
            {visiblePeople.length === 0 && <p className="empty">No one matches. They may need to sign in once first.</p>}
            {visiblePeople.map((p) => (
              <button
                type="button"
                key={p.id}
                className="person"
                aria-pressed={receiver && receiver.id === p.id}
                onClick={() => setReceiver(p)}
              >
                <Avatar name={p.name} />
                <span>
                  {p.name}
                  <small>{p.email}</small>
                </span>
              </button>
            ))}
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="button" className="btn btn-primary" onClick={sendCode} disabled={!receiver || busy}>
              {busy ? 'Sending code' : 'Send code to ' + (receiver ? receiver.name.split(' ')[0] : 'them')}
            </button>
          </div>
        </>
      )}

      {step === 'code' && (
        <form onSubmit={confirm}>
          {sent && <p style={{ marginBottom: 'var(--s4)' }}>{codeHelp}</p>}
          {!sent && busy && <p style={{ marginBottom: 'var(--s4)' }}>Sending your code</p>}
          {sent && config.mailEnabled === false && (
            <p className="form-note">
              Email is not switched on yet. While testing, the code is printed in the terminal where the server is running.
            </p>
          )}
          <div className="field">
            <label htmlFor="otp" className="sr-only">
              6 digit code
            </label>
            <input
              id="otp"
              className="code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
              autoFocus
            />
          </div>
          <div className="modal-actions">
            <button type="button" className="btn btn-quiet" onClick={sendCode} disabled={busy}>
              Send a new code
            </button>
            <button type="submit" className="btn btn-primary" disabled={code.length !== 6 || busy}>
              {busy ? 'Checking' : kind === 'take' ? 'Take device' : kind === 'return' ? 'Return device' : 'Hand over'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
