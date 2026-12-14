import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { del, get, post, put, upload } from '../api.js';
import DeviceArt from '../components/DeviceArt.jsx';
import Modal from '../components/Modal.jsx';
import AiAddDialog from '../components/AiAddDialog.jsx';
import { useToast } from '../components/Toast.jsx';
import { timeAgo } from '../format.js';

const EMPTY = { name: '', os_version: '', storage: '', ram: '', chipset: '', notes: '' };
const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
const REASON_MIN = 5;
const REASON_MAX = 100;

// Asks why the device is going off the rack. The reason is required: 5 to 100 characters.
function ArchiveDialog({ device, onClose, onArchived }) {
  const toast = useToast();
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const length = reason.trim().replace(/\s+/g, ' ').length;
  const valid = length >= REASON_MIN && length <= REASON_MAX;
  const showError = touched && !valid;

  async function submit(e) {
    e.preventDefault();
    setTouched(true);
    if (!valid) return;
    setSaving(true);
    try {
      await post('/api/admin/devices/' + device.id + '/archive', { reason: reason.trim() });
      toast(device.name + ' archived. Its history is kept.');
      onArchived();
    } catch (err) {
      toast(err.message, 'error');
      setSaving(false);
    }
  }

  return (
    <Modal title={'Archive ' + device.name + '?'} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <p style={{ marginBottom: 'var(--s4)' }}>
          It will disappear from the rack and no one can take it. Its history stays, and you can restore it any time.
        </p>
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="archive-reason">Reason for archiving</label>
          <textarea
            id="archive-reason"
            className="input"
            rows={3}
            maxLength={REASON_MAX}
            placeholder="For example: screen cracked, sent for repair"
            value={reason}
            aria-invalid={showError}
            aria-describedby="archive-reason-help"
            autoFocus
            onChange={(e) => setReason(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          <div id="archive-reason-help" className="reason-help">
            {showError ? (
              <span className="field-error" role="alert">
                {length < REASON_MIN
                  ? 'Write at least ' + REASON_MIN + ' characters.'
                  : 'Keep it to ' + REASON_MAX + ' characters.'}
              </span>
            ) : (
              <span className="hint">Required, {REASON_MIN} to {REASON_MAX} characters.</span>
            )}
            <span className={'reason-count' + (showError ? ' reason-count-bad' : '')}>
              {length}/{REASON_MAX}
            </span>
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Keep on rack
          </button>
          <button type="submit" className="btn btn-danger" disabled={saving || (touched && !valid)}>
            {saving ? 'Archiving' : 'Archive device'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function DeviceForm({ device, onClose, onSaved }) {
  const toast = useToast();
  const { config } = useAuth();
  const [form, setForm] = useState(device ? { ...EMPTY, ...stripNulls(device) } : EMPTY);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  // The photo: a new file picked here, or removing the saved one. Saved with the form.
  const [photoFile, setPhotoFile] = useState(null);
  const [photoPreview, setPhotoPreview] = useState('');
  const [removePhoto, setRemovePhoto] = useState(false);
  const fileInput = useRef(null);

  useEffect(() => () => photoPreview && URL.revokeObjectURL(photoPreview), [photoPreview]);

  function pickPhoto(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) {
      setError('Use a JPG, PNG, WebP or GIF image.');
      return;
    }
    if (file.size > PHOTO_MAX_BYTES) {
      setError('That photo is too big. Use one under 5 MB.');
      return;
    }
    setError('');
    setPhotoFile(file);
    setPhotoPreview(URL.createObjectURL(file));
    setRemovePhoto(false);
  }

  function clearPhoto() {
    setPhotoFile(null);
    setPhotoPreview('');
    setRemovePhoto(Boolean(device && device.photo));
  }

  const hasSavedPhoto = Boolean(device && device.photo && !removePhoto);

  // Asks the AI for the details you left empty. What you already typed is kept.
  async function fillWithAi() {
    if (!form.name.trim()) {
      setError('Type the device name first, then let the AI fill in the rest.');
      return;
    }
    setAiBusy(true);
    setError('');
    try {
      const text = [form.name, form.os_version, form.storage, form.ram, form.chipset].filter(Boolean).join(', ');
      const res = await post('/api/admin/ai/devices', { text });
      const found = res.devices[0];
      if (!found) throw new Error('The AI found no details for that device.');
      setForm((f) => ({
        ...f,
        os_version: f.os_version || found.os_version,
        storage: f.storage || found.storage,
        ram: f.ram || found.ram,
        chipset: f.chipset || found.chipset,
        notes: f.notes || found.notes,
      }));
      toast('Details filled in. Check them before saving.');
    } catch (err) {
      setError(err.message);
    }
    setAiBusy(false);
  }

  function change(field) {
    return (e) => setForm({ ...form, [field]: e.target.value });
  }

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    let id = device && device.id;
    try {
      if (device) await put('/api/admin/devices/' + device.id, form);
      else id = (await post('/api/admin/devices', form)).id;
    } catch (err) {
      setError(err.message);
      setBusy(false);
      return;
    }
    try {
      if (photoFile) await upload('/api/admin/devices/' + id + '/photo', photoFile);
      else if (removePhoto) await del('/api/admin/devices/' + id + '/photo');
      toast(device ? 'Saved changes to ' + form.name : form.name + ' added to the rack');
    } catch (err) {
      toast(form.name + ' was saved, but the photo was not: ' + err.message, 'error');
    }
    setBusy(false);
    onSaved();
  }

  return (
    <Modal title={device ? 'Edit ' + device.name : 'Add a device'} onClose={onClose} wide sticky>
      <form onSubmit={submit}>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="form-grid">
          <div className="field wide">
            <label htmlFor="f-name">Device name</label>
            <input id="f-name" className="input" value={form.name} onChange={change('name')} autoFocus required />
            <span className="hint">Only the name is required. You can add the rest later.</span>
          </div>
          <div className="field wide">
            <label htmlFor="f-photo">Photo</label>
            <div className="photo-field">
              <div className="photo-preview">
                {photoPreview ? (
                  <img src={photoPreview} alt={'New photo of ' + (form.name || 'the device')} />
                ) : (
                  <DeviceArt
                    name={form.name}
                    id={device && device.id}
                    photo={hasSavedPhoto ? device.photo : null}
                  />
                )}
              </div>
              <div>
                <input
                  id="f-photo"
                  ref={fileInput}
                  type="file"
                  accept={PHOTO_TYPES.join(',')}
                  onChange={pickPhoto}
                  hidden
                />
                <div className="photo-buttons">
                  <button type="button" className="btn btn-small" onClick={() => fileInput.current.click()}>
                    {photoPreview || hasSavedPhoto ? 'Change photo' : 'Upload photo'}
                  </button>
                  {(photoPreview || hasSavedPhoto) && (
                    <button type="button" className="btn btn-small btn-quiet" onClick={clearPhoto}>
                      Remove photo
                    </button>
                  )}
                </div>
                <span className="hint">
                  JPG, PNG, WebP or GIF, up to 5 MB. With no photo, the default drawing is shown.
                </span>
              </div>
            </div>
          </div>
          <div className="field">
            <label htmlFor="f-os">OS version</label>
            <input id="f-os" className="input" placeholder="Android 14" value={form.os_version} onChange={change('os_version')} />
          </div>
          <div className="field">
            <label htmlFor="f-storage">Storage</label>
            <input id="f-storage" className="input" placeholder="128 GB" value={form.storage} onChange={change('storage')} />
          </div>
          <div className="field">
            <label htmlFor="f-ram">RAM</label>
            <input id="f-ram" className="input" placeholder="8 GB" value={form.ram} onChange={change('ram')} />
          </div>
          <div className="field">
            <label htmlFor="f-chipset">Chipset</label>
            <input id="f-chipset" className="input" value={form.chipset} onChange={change('chipset')} />
          </div>
          <div className="field wide">
            <label htmlFor="f-notes">Notes</label>
            <textarea
              id="f-notes"
              className="input"
              style={{ minHeight: 150 }}
              maxLength={900}
              value={form.notes}
              onChange={change('notes')}
            />
          </div>
          {device && (
            <div className="field wide block-field">
              <label className="block-toggle">
                <input
                  type="checkbox"
                  className="block-check"
                  checked={Boolean(form.blocked)}
                  onChange={(e) => setForm({ ...form, blocked: e.target.checked })}
                />
                <span className="block-switch" aria-hidden="true" />
                <span className="block-text">
                  <b>Block this device</b>
                  <small>
                    {device.holder_id
                      ? 'It stays with ' + device.holder_name + '. Only they can hand it over or return it. Nobody else can take or request it.'
                      : 'Nobody can take or request it. It shows as taken on the rack until you unblock it.'}
                  </small>
                </span>
              </label>
            </div>
          )}
        </div>
        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-quiet"
            disabled={!config.aiEnabled || aiBusy || busy}
            title={config.aiEnabled ? '' : 'Add OPENAI_API_KEY to the .env file to turn this on'}
            onClick={fillWithAi}
          >
            {aiBusy ? 'Asking AI' : 'Fill with AI'}
          </button>
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy || !form.name.trim()}>
            {busy ? 'Saving' : device ? 'Save changes' : 'Add device'}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function stripNulls(obj) {
  const out = {};
  Object.keys(obj).forEach((k) => {
    if (obj[k] !== null && obj[k] !== undefined) out[k] = obj[k];
  });
  return out;
}

export default function Admin() {
  const { user, config } = useAuth();
  const toast = useToast();
  const [devices, setDevices] = useState(null);
  const [aiOpen, setAiOpen] = useState(false);
  const [form, setForm] = useState(null); // null = closed, {} = add, device = edit
  const [confirmArchive, setConfirmArchive] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setDevices(await get('/api/admin/devices'));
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
        <h1>Manage devices</h1>
        <p className="form-error" style={{ marginTop: 'var(--s4)' }}>
          Only admins can manage devices. <Link to="/">Back to devices</Link>
        </p>
      </main>
    );
  }
  if (error) return <main className="page"><p className="form-error">{error}</p></main>;
  if (!devices) return <main className="page">Loading devices</main>;

  async function restore(d) {
    try {
      await post('/api/admin/devices/' + d.id + '/restore');
      toast(d.name + ' is back on the rack');
      load();
    } catch (e) {
      toast(e.message, 'error');
    }
  }

  const active = devices.filter((d) => !d.archived);
  const archived = devices.filter((d) => d.archived);

  function table(list) {
    return (
      <table className="table table-cards">
        <thead>
          <tr>
            <th>Device</th>
            <th className="hide-small">Specs</th>
            <th>Status</th>
            <th>Owner</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {list.map((d) => (
            <tr key={d.id} className={d.archived ? 'row-archived' : ''}>
              <td>
                <span className="table-thumb">
                  <DeviceArt name={d.name} id={d.id} photo={d.photo} />
                  <Link to={'/devices/' + d.id}>{d.name}</Link>
                </span>
              </td>
              <td className="hide-small cell-wide" data-label="Specs">{[d.os_version, d.storage, d.ram, d.chipset].filter(Boolean).join(', ') || 'Not added'}</td>
              <td data-label="Status">
                {d.archived ? (
                  <span className="status-stack">
                    <span className="status-pill status-archived">Archived</span>
                    {d.archive_reason && <span className="archive-reason">{d.archive_reason}</span>}
                    {(d.archived_by_name || d.archived_at) && (
                      <small className="archive-meta">
                        {d.archived_by_name ? 'by ' + d.archived_by_name : ''}
                        {d.archived_by_name && d.archived_at ? ', ' : ''}
                        {d.archived_at ? timeAgo(d.archived_at) : ''}
                      </small>
                    )}
                  </span>
                ) : d.blocked ? (
                  <span className="status-pill status-blocked">Blocked</span>
                ) : d.holder_id ? (
                  <span className="status-pill status-taken">Taken</span>
                ) : (
                  <span className="status-pill status-available">Available</span>
                )}
              </td>
              <td data-label="Owner">
                {d.holder_id ? (
                  <span className="person-cell">
                    <b>{d.holder_name}</b>
                    <small>{d.holder_designation || 'No designation yet'}</small>
                  </span>
                ) : (
                  <span className="cell-empty">{d.archived ? 'Off the rack' : 'On the rack'}</span>
                )}
              </td>
              <td>
                <div className="cell-actions">
                  <button type="button" className="btn btn-small" onClick={() => setForm(d)}>
                    Edit
                  </button>
                  {d.archived ? (
                    <button type="button" className="btn btn-small" onClick={() => restore(d)}>
                      Restore
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="btn btn-small"
                      disabled={Boolean(d.holder_id)}
                      title={d.holder_id ? 'Return the device before archiving it' : ''}
                      onClick={() => setConfirmArchive(d)}
                    >
                      Archive
                    </button>
                  )}
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    );
  }

  return (
    <main className="page">
      <div className="admin-top">
        <div>
          <h1>Manage devices</h1>
          <p style={{ color: 'var(--slate)', marginTop: 'var(--s2)' }}>
            Add devices, edit their specs, or archive ones you no longer use. Archived devices keep their history.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 'var(--s2)' }}>
          <button
            type="button"
            className="btn"
            disabled={!config.aiEnabled}
            title={config.aiEnabled ? '' : 'Add OPENAI_API_KEY to the .env file to turn this on'}
            onClick={() => setAiOpen(true)}
          >
            Add with AI
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setForm({})}>
            Add device
          </button>
        </div>
      </div>

      <section className="panel" style={{ marginBottom: 'var(--s5)' }}>
        <div className="panel-head">
          <h2>On the rack ({active.length})</h2>
        </div>
        {active.length === 0 ? <p className="empty">No active devices. Add the first one.</p> : table(active)}
      </section>

      <section className="panel">
        <div className="panel-head">
          <h2>Archived ({archived.length})</h2>
        </div>
        {archived.length === 0 ? <p className="empty">Nothing archived.</p> : table(archived)}
      </section>

      {aiOpen && (
        <AiAddDialog
          existingNames={devices.map((d) => d.name)}
          onClose={() => setAiOpen(false)}
          onSaved={() => {
            setAiOpen(false);
            load();
          }}
        />
      )}

      {form && (
        <DeviceForm
          device={form.id ? form : null}
          onClose={() => setForm(null)}
          onSaved={() => {
            setForm(null);
            load();
          }}
        />
      )}

      {confirmArchive && (
        <ArchiveDialog
          device={confirmArchive}
          onClose={() => setConfirmArchive(null)}
          onArchived={() => {
            setConfirmArchive(null);
            load();
          }}
        />
      )}
    </main>
  );
}
