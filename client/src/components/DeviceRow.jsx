import { Link } from 'react-router-dom';
import Avatar from './Avatar.jsx';
import { platformOf, specsOf, timeAgo } from '../format.js';

// One device, shown like a unit in a rack.
export default function DeviceRow({ device, me, onAction }) {
  const busy = Boolean(device.holder_id);
  const mine = device.holder_id === me.id;
  const specs = specsOf(device);

  return (
    <article className={'unit' + (mine ? ' unit-mine' : '')}>
      <div className="unit-ear">
        <span className={'led ' + (busy ? 'led-busy' : 'led-free')} aria-hidden="true" />
      </div>
      <div className="unit-body">
        <div className="unit-title">
          <Link to={'/devices/' + device.id}>{device.name}</Link>
          <span className="chip">{platformOf(device.name)}</span>
        </div>
        <p className="unit-specs">
          {specs.length === 0 ? (
            <span>Specs not added yet</span>
          ) : (
            specs.map(([label, value]) => (
              <span key={label}>
                {label} <b>{value}</b>
              </span>
            ))
          )}
        </p>
        <p className="unit-status">
          {busy ? (
            <>
              <Avatar name={device.holder_name} small />
              <span>
                <b>{mine ? 'You' : device.holder_name}</b> got it {timeAgo(device.taken_at)}
              </span>
            </>
          ) : (
            <span>
              Available on the rack
              {device.checked_in_with && <> · checked in with <b>{device.checked_in_with}</b></>}
            </span>
          )}
          {device.waiting > 0 && <span className="chip chip-waiting">{device.waiting} waiting</span>}
        </p>
      </div>
      <div className="unit-actions">
        {!busy && (
          <button type="button" className="btn btn-primary" onClick={() => onAction('take', device)}>
            Take
          </button>
        )}
        {busy && !mine && (
          device.requested_by_me ? (
            <button type="button" className="btn" disabled>
              Requested
            </button>
          ) : (
            <button type="button" className="btn" onClick={() => onAction('request', device)}>
              Request
            </button>
          )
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
      </div>
    </article>
  );
}
