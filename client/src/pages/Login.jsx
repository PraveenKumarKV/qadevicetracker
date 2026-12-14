import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { useToast } from '../components/Toast.jsx';

const EMPTY = { name: '', designation: '', email: '', password: '', confirm: '' };

// Only work emails: name@codewave.com. The server sends the same pattern it checks with.
function emailRegex(config) {
  const fallback = '^[A-Za-z0-9._%+-]+@codewave\\.com$';
  return new RegExp(config.emailPattern || fallback, 'i');
}

export default function Login() {
  const { config, login, register, loginGoogle } = useAuth();
  const toast = useToast();
  const [mode, setMode] = useState('signin'); // 'signin' or 'register'
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const buttonRef = useRef(null);

  const domain = config.domain || 'codewave.com';
  const passwordMin = config.passwordMin || 8;
  const emailRe = emailRegex(config);
  const email = form.email.trim();
  const emailOk = emailRe.test(email);

  // Google's own sign-in button, shown only when a client ID is set in .env.
  useEffect(() => {
    if (!config.googleClientId) return undefined;
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => {
      if (!window.google || !buttonRef.current) return;
      window.google.accounts.id.initialize({
        client_id: config.googleClientId,
        hd: config.domain,
        callback: async (response) => {
          try {
            await loginGoogle(response.credential);
          } catch (e) {
            setError(e.message);
          }
        },
      });
      drawButton();
    };
    // Google draws the button at a fixed width, so redraw it whenever the form changes width.
    function drawButton() {
      const slot = buttonRef.current;
      if (!window.google || !slot) return;
      // As wide as the email and password fields; Google allows 200 to 400 px.
      const width = Math.round(Math.min(400, Math.max(200, slot.getBoundingClientRect().width)));
      if (slot.dataset.width === String(width)) return;
      slot.dataset.width = String(width);
      slot.innerHTML = '';
      window.google.accounts.id.renderButton(slot, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        logo_alignment: 'center',
        width,
      });
    }
    const watch = new ResizeObserver(() => drawButton());
    if (buttonRef.current) watch.observe(buttonRef.current);
    document.body.appendChild(script);
    return () => {
      watch.disconnect();
      script.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.googleClientId]);

  function change(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  function blur(field) {
    return () => setTouched({ ...touched, [field]: true });
  }

  function switchTo(next) {
    setMode(next);
    setError('');
    setTouched({});
    setForm((f) => ({ ...EMPTY, email: f.email }));
  }

  // What is still wrong with the registration form, field by field.
  const problems = {
    name: form.name.trim().length < 2 ? 'Enter your full name.' : '',
    designation: form.designation.trim().length < 2 ? 'Enter your designation, for example QA Engineer.' : '',
    email: !emailOk ? 'Use your work email ending in @' + domain + '.' : '',
    password: form.password.length < passwordMin ? 'Use at least ' + passwordMin + ' characters.' : '',
    confirm: form.confirm !== form.password ? 'The two passwords do not match.' : '',
  };
  const registerReady = Object.values(problems).every((p) => !p);
  const show = (field) => (touched[field] || touched.submit) && problems[field];

  async function submitSignIn(e) {
    e.preventDefault();
    setTouched({ submit: true });
    if (!emailOk) {
      setError('Use your work email ending in @' + domain + '.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await login(email, form.password);
    } catch (err) {
      if (err.code === 'not_found') {
        toast('No account found for ' + email + '. Please register to create one.', 'error');
        switchTo('register');
      } else if (err.code === 'no_password') {
        toast('Your account has no password yet. Register with this email to set one.', 'error');
        switchTo('register');
      } else {
        setError(err.message);
      }
    }
    setBusy(false);
  }

  async function submitRegister(e) {
    e.preventDefault();
    setTouched({ submit: true });
    if (!registerReady) return;
    setBusy(true);
    setError('');
    try {
      await register({
        name: form.name.trim(),
        designation: form.designation.trim(),
        email,
        password: form.password,
      });
      toast('Welcome, ' + form.name.trim() + '. Your account is ready.');
    } catch (err) {
      if (err.code === 'exists') {
        toast(err.message, 'error');
        switchTo('signin');
      } else {
        setError(err.message);
      }
    }
    setBusy(false);
  }

  const fieldError = (field) =>
    show(field) ? (
      <span className="field-error" id={'err-' + field}>
        {problems[field]}
      </span>
    ) : null;

  return (
    <div className="login">
      <div className="login-side">
        <h1>See which device is where.</h1>
        <p>
          Take a test phone, hand it to a teammate, or put it back. Every move is confirmed with a code and logged, so
          nobody has to ask around.
        </p>
        <div className="login-rack" aria-hidden="true">
          <div className="login-unit">
            <span>iPhone 14 Plus</span>
            <span className="led led-free" />
          </div>
          <div className="login-unit">
            <span>Google Pixel 7</span>
            <span className="led led-busy" />
          </div>
          <div className="login-unit">
            <span>Samsung F23</span>
            <span className="led led-free" />
          </div>
        </div>
      </div>

      <div className="login-main">
        <div className="login-card">
          <div className="segmented login-tabs" role="tablist" aria-label="Sign in or register">
            <button type="button" role="tab" aria-selected={mode === 'signin'} aria-pressed={mode === 'signin'} onClick={() => switchTo('signin')}>
              Sign in
            </button>
            <button type="button" role="tab" aria-selected={mode === 'register'} aria-pressed={mode === 'register'} onClick={() => switchTo('register')}>
              Register
            </button>
          </div>

          <h2>{mode === 'signin' ? 'Sign in' : 'Create your account'}</h2>
          <p>
            {mode === 'signin'
              ? 'Use your @' + domain + ' email and password.'
              : 'First time here? Register with your @' + domain + ' email.'}
          </p>

          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}

          {mode === 'signin' ? (
            <form onSubmit={submitSignIn} noValidate>
              <div className="field">
                <label htmlFor="in-email">Work email</label>
                <input
                  id="in-email"
                  className="input"
                  type="email"
                  autoComplete="username"
                  placeholder={'you@' + domain}
                  value={form.email}
                  onChange={change('email')}
                  autoFocus
                />
              </div>
              <div className="field">
                <label htmlFor="in-password">Password</label>
                <input
                  id="in-password"
                  className="input"
                  type="password"
                  autoComplete="current-password"
                  value={form.password}
                  onChange={change('password')}
                />
                <span className="hint">Forgot it? Ask an admin to set a new one.</span>
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy || !email || !form.password}>
                {busy ? 'Signing in' : 'Sign in'}
              </button>
              <p className="login-switch">
                New here?{' '}
                <button type="button" className="link-button" onClick={() => switchTo('register')}>
                  Register
                </button>
              </p>
            </form>
          ) : (
            <form onSubmit={submitRegister} noValidate>
              <div className="field">
                <label htmlFor="reg-name">Full name</label>
                <input
                  id="reg-name"
                  className="input"
                  autoComplete="name"
                  value={form.name}
                  onChange={change('name')}
                  onBlur={blur('name')}
                  aria-invalid={Boolean(show('name'))}
                  aria-describedby="err-name"
                  autoFocus
                />
                {fieldError('name')}
              </div>
              <div className="field">
                <label htmlFor="reg-designation">Designation</label>
                <input
                  id="reg-designation"
                  className="input"
                  autoComplete="organization-title"
                  placeholder="QA Engineer"
                  value={form.designation}
                  onChange={change('designation')}
                  onBlur={blur('designation')}
                  aria-invalid={Boolean(show('designation'))}
                  aria-describedby="err-designation"
                />
                {fieldError('designation')}
              </div>
              <div className="field">
                <label htmlFor="reg-email">Work email</label>
                <input
                  id="reg-email"
                  className="input"
                  type="email"
                  autoComplete="username"
                  placeholder={'you@' + domain}
                  value={form.email}
                  onChange={change('email')}
                  onBlur={blur('email')}
                  aria-invalid={Boolean(show('email'))}
                  aria-describedby="err-email"
                />
                {fieldError('email')}
              </div>
              <div className="field">
                <label htmlFor="reg-password">Password</label>
                <input
                  id="reg-password"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={form.password}
                  onChange={change('password')}
                  onBlur={blur('password')}
                  aria-invalid={Boolean(show('password'))}
                  aria-describedby="err-password"
                />
                {fieldError('password') || <span className="hint">At least {passwordMin} characters.</span>}
              </div>
              <div className="field">
                <label htmlFor="reg-confirm">Confirm password</label>
                <input
                  id="reg-confirm"
                  className="input"
                  type="password"
                  autoComplete="new-password"
                  value={form.confirm}
                  onChange={change('confirm')}
                  onBlur={blur('confirm')}
                  aria-invalid={Boolean(show('confirm'))}
                  aria-describedby="err-confirm"
                />
                {fieldError('confirm')}
              </div>
              <button type="submit" className="btn btn-primary" style={{ width: '100%' }} disabled={busy}>
                {busy ? 'Creating account' : 'Create account'}
              </button>
              <p className="login-switch">
                Already registered?{' '}
                <button type="button" className="link-button" onClick={() => switchTo('signin')}>
                  Sign in
                </button>
              </p>
            </form>
          )}

          {config.googleClientId && (
            <>
              <p className="divider">or</p>
              <div ref={buttonRef} className="google-slot" />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
