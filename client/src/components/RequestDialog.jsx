import { useState } from 'react';
import Modal from './Modal.jsx';
import { useToast } from './Toast.jsx';
import { post } from '../api.js';

// Ask the person who has a device to pass it on. They get an email with your note.
export default function RequestDialog({ device, onClose, onDone }) {
  const toast = useToast();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const holderFirst = (device.holder_name || 'them').split(' ')[0];

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await post('/api/devices/' + device.id + '/request-access', { message });
      if (res.emailed === false) {
        toast('Request saved, but the email to ' + device.holder_name + ' could not be sent.', 'error');
      } else {
        toast(device.holder_name + ' has been emailed about ' + device.name + '.');
      }
      onDone();
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Modal title={'Request ' + device.name} onClose={onClose}>
      <form onSubmit={submit}>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <p style={{ marginBottom: 'var(--s4)' }}>
          {device.holder_name} has this device right now. We will email {holderFirst} your request, and email you when
          it is returned.
        </p>
        <div className="field">
          <label htmlFor="req-note">Note for {holderFirst} (optional)</label>
          <textarea
            id="req-note"
            className="input"
            maxLength={300}
            placeholder="I need it for testing tomorrow morning"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            autoFocus
          />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Sending' : 'Send request'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
