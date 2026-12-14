import { useState } from 'react';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { post } from '../api.js';

// Paste one device or a whole list. The AI fills in the details, you check them, then add.
export default function AiAddDialog({ existingNames, onClose, onSaved }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [rows, setRows] = useState(null); // null = still typing, array = reviewing
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const taken = new Set(existingNames.map((n) => n.toLowerCase()));

  async function find(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await post('/api/admin/ai/devices', { text });
      if (res.devices.length === 0) {
        setError('The AI did not find any devices in that text. Try one device per line.');
      } else {
        setRows(res.devices.map((d) => ({ ...d, checked: !taken.has(d.name.toLowerCase()) })));
      }
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  function toggle(index) {
    setRows(rows.map((r, i) => (i === index ? { ...r, checked: !r.checked } : r)));
  }

  async function addSelected() {
    const chosen = rows.filter((r) => r.checked);
    setBusy(true);
    setError('');
    let added = 0;
    try {
      for (const r of chosen) {
        // eslint-disable-next-line no-await-in-loop
        await post('/api/admin/devices', {
          name: r.name,
          os_version: r.os_version,
          storage: r.storage,
          ram: r.ram,
          chipset: r.chipset,
          notes: r.notes,
        });
        added += 1;
      }
      toast(added + (added === 1 ? ' device added' : ' devices added') + ' to the rack');
      onSaved();
    } catch (err) {
      setError(err.message + (added ? ' ' + added + ' were added before this.' : ''));
      setBusy(false);
    }
  }

  const selected = rows ? rows.filter((r) => r.checked).length : 0;

  return (
    <Modal title="Add devices with AI" onClose={onClose} wide sticky>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}

      {rows === null && (
        <form onSubmit={find}>
          <div className="field">
            <label htmlFor="ai-text">Devices</label>
            <textarea
              id="ai-text"
              className="input"
              style={{ minHeight: 140 }}
              placeholder={'Samsung Galaxy S23\nGoogle Pixel 8, 128GB\nOnePlus 11'}
              value={text}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
            <span className="hint">One device per line. Storage or RAM you type is kept as written.</span>
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy || !text.trim()}>
              {busy ? 'Looking up' : 'Find details'}
            </button>
          </div>
        </form>
      )}

      {rows !== null && (
        <>
          <p className="form-note">
            The AI suggests these details and can be wrong. Check them, and fix anything later with Edit.
          </p>
          <table className="table">
            <thead>
              <tr>
                <th />
                <th>Device</th>
                <th>Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => {
                const already = taken.has(r.name.toLowerCase());
                return (
                  <tr key={i}>
                    <td>
                      <input
                        type="checkbox"
                        checked={r.checked}
                        onChange={() => toggle(i)}
                        aria-label={'Add ' + r.name}
                      />
                    </td>
                    <td>
                      <b>{r.name}</b>
                      {already && <div style={{ color: 'var(--slate)', fontSize: 13 }}>Already on the rack</div>}
                    </td>
                    <td>
                      {[r.os_version, r.storage, r.ram, r.chipset].filter(Boolean).join(', ') || 'No details found'}
                      {r.notes && (
                        <div style={{ color: 'var(--slate)', fontSize: 13, whiteSpace: 'pre-line', marginTop: 4 }}>
                          {r.notes}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setRows(null)} disabled={busy}>
              Back
            </button>
            <button type="button" className="btn btn-primary" onClick={addSelected} disabled={busy || selected === 0}>
              {busy ? 'Adding' : 'Add ' + selected + (selected === 1 ? ' device' : ' devices')}
            </button>
          </div>
        </>
      )}
    </Modal>
  );
}
