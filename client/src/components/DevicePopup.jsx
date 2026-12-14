import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api.js';
import Modal from './Modal.jsx';
import Avatar from './Avatar.jsx';
import EventRow from './EventRow.jsx';
import DeviceArt from './DeviceArt.jsx';
import { fullDate, isTaken, platformOf, timeAgo } from '../format.js';
import { useToast } from './Toast.jsx';

const SPEC_FIELDS = [
  ['os_version', 'OS version'],
  ['storage', 'Storage'],
  ['ram', 'RAM'],
  ['chipset', 'Chipset'],
];

// The pop up that opens when you click the device inside a locker.
// It shows everything about the device and the actions that fit its state.
export default function DevicePopup({ device, me, focus, onClose, onAction }) {
  const [moves, setMoves] = useState(null);
  const [waiting, setWaiting] = useState([]);
  const waitingRef = useRef(null);
  const toast = useToast();
  const busy = isTaken(device);
  const mine = Boolean(device.holder_id) && device.holder_id === me.id;
  const blocked = Boolean(device.blocked);
  const locked = blocked && !mine;

  useEffect(() => {
    let live = true;
    get('/api/devices/' + device.id)
      .then((data) => {
        if (!live) return;
        setMoves(data.history.slice(0, 3));
        setWaiting(data.requests);
      })
      .catch(() => live && setMoves([]));
    return () => {
      live = false;
    };
  }, [device.id]);

  // Opened from the "waiting" tag: bring the list into view.
  useEffect(() => {
    if (focus === 'waiting' && waiting.length > 0 && waitingRef.current) {
      waitingRef.current.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }, [focus, waiting]);

  return (
    <Modal title={device.name} onClose={onClose} wide sticky>
      <div className={'popup blocked-area' + (locked ? ' blocked-area-locked' : '')}>
        <div className="popup-art">
          {/* Always the true colours here: the status line already says whether it is taken */}
          <DeviceArt name={device.name} id={device.id} photo={device.photo} />
        </div>

        <div className="popup-main">
          <div className="status-line">
            <span className={'led ' + (busy ? 'led-busy' : 'led-free')} aria-hidden="true" />
            {device.holder_id ? (
              <>
                <Avatar name={device.holder_name} small />
                <span>
                  With <b>{mine ? 'you' : device.holder_name}</b> since{' '}
                  <span title={fullDate(device.taken_at)}>{timeAgo(device.taken_at)}</span>
                </span>
              </>
            ) : busy ? (
              <span>Taken · blocked by an admin</span>
            ) : (
              <span>
                Available in the locker
                {device.checked_in_with && <> · checked in with <b>{device.checked_in_with}</b></>}
              </span>
            )}
          </div>
          <div className="popup-chips">
            <span className="chip">{platformOf(device.name)}</span>
            {blocked && <span className="chip chip-archived">Blocked</span>}
            {device.waiting > 0 && <span className="chip chip-waiting">{device.waiting} waiting</span>}
          </div>

          {waiting.length > 0 && (
            <section
              ref={waitingRef}
              className={'waiting-list' + (focus === 'waiting' ? ' waiting-list-focus' : '')}
              aria-label="People waiting for this device"
            >
              <h3 className="popup-heading">Waiting for this device ({waiting.length})</h3>
              {mine && <p className="waiting-hint">Pick anyone below to hand it to them.</p>}
              {waiting.map((r) => (
                <div className="waiting-row" key={r.id}>
                  <Avatar name={r.requester_name} small />
                  <div className="waiting-who">
                    <b>{r.requester_name}</b>
                    <small title={fullDate(r.created_at)}>
                      asked {timeAgo(r.created_at)}
                      {r.message ? ': ' + r.message : ''}
                    </small>
                  </div>
                  {mine && (
                    <button
                      type="button"
                      className="btn btn-small btn-primary"
                      onClick={() =>
                        onAction('handover', device, { id: r.requester_id, name: r.requester_name, email: r.requester_email })
                      }
                    >
                      Hand over
                    </button>
                  )}
                </div>
              ))}
            </section>
          )}

          <dl className="specs popup-specs">
            {SPEC_FIELDS.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd className={device[key] ? '' : 'not-set'}>{device[key] || 'Not added'}</dd>
              </div>
            ))}
          </dl>

          {device.notes && (
            <>
              <h3 className="popup-heading">Notes</h3>
              <p className="popup-notes">{device.notes}</p>
            </>
          )}

          {moves && moves.length > 0 && (
            <>
              <h3 className="popup-heading">Latest moves</h3>
              {moves.map((e) => (
                <EventRow key={e.id} event={e} />
              ))}
            </>
          )}
        </div>
      </div>

      <div className={'modal-actions popup-actions' + (blocked ? ' popup-actions-blocked' : '')}>
        {blocked && (
          <p className="blocked-note" role="status">
            {mine
              ? 'Blocked: this device is held for you. Only you can hand it over or return it.'
              : 'This device is blocked. Nobody can take or request it right now.'}
          </p>
        )}
        <Link to={'/devices/' + device.id} className="btn">
          Full page
        </Link>
        {!busy && (
          <button type="button" className="btn btn-primary" onClick={() => onAction('take', device)}>
            Take
          </button>
        )}
        {mine && (
          <>
            <button type="button" className="btn" onClick={() => onAction('handover', device)}>
              Hand over
            </button>
            <button type="button" className="btn btn-primary" onClick={() => onAction('return', device)}>
              Return
            </button>
          </>
        )}
        {busy && !mine && (
          device.requested_by_me && !blocked ? (
            <button type="button" className="btn" disabled>
              Requested
            </button>
          ) : (
            <button
              type="button"
              className={'btn ' + (blocked ? 'btn-blocked' : 'btn-primary')}
              aria-disabled={blocked}
              onClick={() => (blocked ? toast('Device is blocked', 'error') : onAction('request', device))}
            >
              Request
            </button>
          )
        )}
      </div>
    </Modal>
  );
}
