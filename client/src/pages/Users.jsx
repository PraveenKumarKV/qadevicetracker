import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { del, get, put } from '../api.js';
import Modal from '../components/Modal.jsx';
import { useToast } from '../components/Toast.jsx';

// Letters and digits that are hard to mix up when read aloud or typed.
const PASSWORD_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

function generatePassword(length = 12) {
  const values = new Uint32Array(length);
  window.crypto.getRandomValues(values);
  return Array.from(values, (v) => PASSWORD_CHARS[v % PASSWORD_CHARS.length]).join('');
}

// Set a new password for someone who forgot theirs. The admin then tells them the new one.
function PasswordDialog({ person, passwordMin, onClose, onSaved }) {
  const toast = useToast();
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  function generate() {
    setPassword(generatePassword());
    setVisible(true);
    setError('');
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      toast('Password copied');
    } catch (e) {
      toast('Could not copy. Select the password and copy it yourself.', 'error');
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (password.length < passwordMin) {
      setError('Use at least ' + passwordMin + ' characters.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await put('/api/admin/users/' + person.id + '/password', { password });
      toast('New password set for ' + person.name + '. Share it with them privately.');
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={'Set a password for ' + person.name} onClose={onClose}>
      <form onSubmit={submit}>
        <p style={{ marginBottom: 'var(--s4)', color: 'var(--slate)' }}>
          Their old password stops working. Tell {person.name} the new one privately, and they can sign in with it
          straight away.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="new-password">New password</label>
          <div className="password-row">
            <input
              id="new-password"
              className="input"
              type={visible ? 'text' : 'password'}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
            <button type="button" className="btn btn-small" onClick={() => setVisible(!visible)}>
              {visible ? 'Hide' : 'Show'}
            </button>
          </div>
          <span className="hint">At least {passwordMin} characters.</span>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn btn-quiet" onClick={generate}>
            Generate one
          </button>
          <button type="button" className="btn" onClick={copy} disabled={!password}>
            Copy
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !password}>
            {busy ? 'Saving' : 'Set password'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Fix someone's name or designation.
function EditDialog({ person, onClose, onSaved }) {
  const toast = useToast();
  const [name, setName] = useState(person.name);
  const [designation, setDesignation] = useState(person.designation || '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await put('/api/admin/users/' + person.id, { name, designation });
      toast('Saved changes to ' + name);
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={'Edit ' + person.name} onClose={onClose}>
      <form onSubmit={submit}>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="u-name">Full name</label>
          <input id="u-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoFocus required />
        </div>
        <div className="field">
          <label htmlFor="u-designation">Designation</label>
          <input
            id="u-designation"
            className="input"
            placeholder="QA Engineer"
            value={designation}
            onChange={(e) => setDesignation(e.target.value)}
          />
        </div>
        <div className="field">
          <label>Email</label>
          <p>{person.email}</p>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || name.trim().length < 2}>
            {busy ? 'Saving' : 'Save changes'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

// Confirm before removing someone. Admins never get here: their row has no Delete button.
function DeleteDialog({ person, onClose, onDeleted }) {
  const toast = useToast();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    setError('');
    try {
      await del('/api/admin/users/' + person.id);
      toast(person.name + ' was removed. Their handover history is kept.');
      onDeleted();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Modal title={'Delete ' + person.name + '?'} onClose={onClose}>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p>
        {person.name} ({person.email}) will be signed out and can no longer sign in or take devices. Their past
        handovers stay in the history. If they need access again, they can register with the same email.
      </p>
      <div className="modal-actions">
        <button type="button" className="btn" onClick={onClose}>
          Keep {person.name}
        </button>
        <button type="button" className="btn btn-danger" onClick={remove} disabled={busy || person.holding > 0}>
          {busy ? 'Deleting' : 'Delete user'}
        </button>
      </div>
    </Modal>
  );
}

export default function Users() {
  const { user, config } = useAuth();
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  const [passwordFor, setPasswordFor] = useState(null);
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const load = useCallback(async () => {
    try {
      setPeople(await get('/api/admin/users'));
    } catch (e) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (user.role === 'admin') load();
  }, [load, user.role]);

  if (user.role !== 'admin') {
    return (
      <main className="page">
        <h1>Manage users</h1>
        <p className="form-error" style={{ marginTop: 'var(--s4)' }}>
          Only admins can manage users. <Link to="/">Back to devices</Link>
        </p>
      </main>
    );
  }
  if (error) return <main className="page"><p className="form-error">{error}</p></main>;
  if (!people) return <main className="page">Loading users</main>;

  const noPassword = people.filter((p) => !p.has_password).length;

  return (
    <main className="page">
      <div className="admin-top">
        <div>
          <h1>Manage users</h1>
          <p style={{ color: 'var(--slate)', marginTop: 'var(--s2)' }}>
            Everyone who has registered. Passwords are stored scrambled, so nobody can read them, admins included. If
            someone forgets theirs, set a new one and tell them.
          </p>
        </div>
      </div>

      <section className="panel">
        <div className="panel-head">
          <h2>
            People ({people.length}){noPassword > 0 && <span className="cell-empty"> · {noPassword} without a password</span>}
          </h2>
        </div>
        {people.length === 0 ? (
          <p className="empty">Nobody has registered yet.</p>
        ) : (
          <table className="table table-cards">
            <thead>
              <tr>
                <th>Name</th>
                <th>Designation</th>
                <th>Email</th>
                <th>Role</th>
                <th>Password</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr key={p.id}>
                  <td>
                    <span className="person-cell">
                      <b>{p.name}</b>
                      {p.holding > 0 && <small>Has {p.holding} device{p.holding > 1 ? 's' : ''}</small>}
                    </span>
                  </td>
                  <td data-label="Designation">{p.designation || <span className="cell-empty">Not added</span>}</td>
                  <td data-label="Email" className="cell-wide cell-email">{p.email}</td>
                  <td data-label="Role">{p.role === 'admin' ? 'Admin' : 'Member'}</td>
                  <td data-label="Password">
                    {p.has_password ? (
                      <span className="status-pill status-available">Set</span>
                    ) : (
                      <span className="status-pill status-muted">Not set</span>
                    )}
                  </td>
                  <td>
                    <div className="cell-actions">
                      <button type="button" className="btn btn-small" onClick={() => setEditing(p)}>
                        Edit
                      </button>
                      <button type="button" className="btn btn-small" onClick={() => setPasswordFor(p)}>
                        Set password
                      </button>
                      {p.role !== 'admin' && (
                        <button
                          type="button"
                          className="btn btn-small btn-danger-quiet"
                          disabled={p.holding > 0}
                          title={p.holding > 0 ? 'They have a device. It has to come back to the rack first.' : ''}
                          onClick={() => setDeleting(p)}
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {passwordFor && (
        <PasswordDialog
          person={passwordFor}
          passwordMin={config.passwordMin || 8}
          onClose={() => setPasswordFor(null)}
          onSaved={() => {
            setPasswordFor(null);
            load();
          }}
        />
      )}

      {deleting && (
        <DeleteDialog
          person={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            load();
          }}
        />
      )}

      {editing && (
        <EditDialog
          person={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            load();
          }}
        />
      )}
    </main>
  );
}
