import { Link } from 'react-router-dom';
import DeviceArt from './DeviceArt.jsx';
import { platformOf, specsOf, timeAgo } from '../format.js';

// One drawer in the storage cabinet.
// The door shows enough to identify the device. Pulling the handle opens it,
// and the device with its actions appears inside.
export default function RackBay({ device, me, open, onToggle, onAction }) {
  const busy = Boolean(device.holder_id);
  const mine = device.holder_id === me.id;
  const specs = specsOf(device);
  const keySpecs = specs.filter(([label]) => label === 'Storage' || label === 'RAM');
  const cavityId = 'cavity-' + device.id;
  const holder = mine ? 'You' : device.holder_name;

  return (
    <article
      className={'bay' + (open ? ' bay-open' : '') + (busy ? ' bay-busy' : '') + (mine ? ' bay-mine' : '')}
    >
      {/* Inside the drawer */}
      <div className="cavity" id={cavityId}>
        <h3 className="cavity-title">{device.name}</h3>
        <div className="cavity-body">
          <div className={'cavity-art' + (busy ? ' cavity-art-out' : '')}>
            <DeviceArt name={device.name} id={device.id} photo={device.photo} ghost={busy} />
          </div>
          <div className="cavity-info">
            <p className="cavity-state">
              {busy ? (
                <>
                  Out of the rack. <b>{holder}</b> got it {timeAgo(device.taken_at)}.
                </>
              ) : (
                <>
                  On the rack and ready to take.
                  {device.checked_in_with && (
                    <>
                      {' '}Last checked in with <b>{device.checked_in_with}</b> {timeAgo(device.checked_in_at)}.
                    </>
                  )}
                </>
              )}
            </p>
            {specs.length === 0 ? (
              <p className="cavity-muted">Specs not added yet</p>
            ) : (
              <dl className="cavity-specs">
                {specs.map(([label, value]) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
        <div className="cavity-actions">
          {!busy && (
            <button type="button" className="btn btn-primary btn-small" onClick={() => onAction('take', device)}>
              Take
            </button>
          )}
          {mine && (
            <>
              <button type="button" className="btn btn-small" onClick={() => onAction('handover', device)}>
                Hand over
              </button>
              <button type="button" className="btn btn-primary btn-small" onClick={() => onAction('return', device)}>
                Return
              </button>
            </>
          )}
          {busy && !mine && (
            device.requested_by_me ? (
              <button type="button" className="btn btn-small" disabled>
                Requested
              </button>
            ) : (
              <button type="button" className="btn btn-small" onClick={() => onAction('request', device)}>
                Request
              </button>
            )
          )}
          <Link to={'/devices/' + device.id} className="btn btn-small btn-ghost-light">
            Details
          </Link>
        </div>
      </div>

      {/* The door */}
      <div className="door">
        <button
          type="button"
          className="handle"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={cavityId}
          aria-label={(open ? 'Close the drawer for ' : 'Open the drawer for ') + device.name}
        >
          <span className="handle-bar">{open ? 'Close' : 'Pull'}</span>
        </button>
        <div className="plate">
          <h3 className="plate-name">{device.name}</h3>
          <div className="plate-tags">
            <span className="chip">{platformOf(device.name)}</span>
            {keySpecs.map(([label, value]) => (
              <span className="chip" key={label}>
                {value}
              </span>
            ))}
            {mine && <span className="chip chip-yours">Yours</span>}
            {device.waiting > 0 && <span className="chip chip-waiting">{device.waiting} waiting</span>}
          </div>
        </div>
        <div className="door-status">
          <span className={'led ' + (busy ? 'led-busy' : 'led-free')} aria-hidden="true" />
          <span>{busy ? 'With ' + (mine ? 'you' : device.holder_name) : 'Available'}</span>
        </div>
      </div>
    </article>
  );
}
