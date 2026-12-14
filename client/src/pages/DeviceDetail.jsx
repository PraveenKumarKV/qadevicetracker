import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { get } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import EventRow from '../components/EventRow.jsx';
import DeviceDialog from '../components/DeviceDialog.jsx';
import { fullDate, isTaken, platformOf, timeAgo } from '../format.js';
import { useToast } from '../components/Toast.jsx';

const SPEC_FIELDS = [
  ['os_version', 'OS version'],
  ['storage', 'Storage'],
  ['ram', 'RAM'],
  ['chipset', 'Chipset'],
];

export default function DeviceDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(null);
  const toast = useToast();

  const load = useCallback(async () => {
    try {
      setData(await get('/api/devices/' + id));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) {
    return (
      <main className="page">
        <Link to="/" className="back">
          <span className="back-icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 16 16">
              <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </span>
          Back to devices
        </Link>
        <p className="form-error">{error}</p>
      </main>
    );
  }
  if (!data) return <main className="page">Loading device</main>;

  const d = data.device;
  const busy = isTaken(d);
  const mine = Boolean(d.holder_id) && d.holder_id === user.id;
  const blocked = Boolean(d.blocked) && !d.archived;
  const locked = blocked && !mine;

  return (
    <main className="page">
      <Link to="/" className="back">
        <span className="back-icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 16 16">
            <path d="M10 3.5 5.5 8l4.5 4.5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        Back to devices
      </Link>

      <div className="device-hero">
        <div>
          <h1>{d.name}</h1>
          <div className="status-line">
            <span className={'led ' + (d.archived ? 'led-archived' : busy ? 'led-busy' : 'led-free')} aria-hidden="true" />
            {d.archived ? (
              <>
                <span className="chip chip-archived">Archived</span>
                <span>
                  {d.archive_reason || 'Off the rack'}
                  {d.archived_at && (
                    <>
                      {' '}·{' '}
                      <span title={fullDate(d.archived_at)}>{timeAgo(d.archived_at)}</span>
                    </>
                  )}
                  {d.archived_by_name && <> by <b>{d.archived_by_name}</b></>}
                </span>
              </>
            ) : d.holder_id ? (
              <>
                <Avatar name={d.holder_name} small />
                <span>
                  With <b>{mine ? 'you' : d.holder_name}</b> since{' '}
                  <span title={fullDate(d.taken_at)}>{timeAgo(d.taken_at)}</span>
                </span>
              </>
            ) : busy ? (
              <span>Taken · blocked by an admin</span>
            ) : (
              <span>
                Available on the rack
                {d.checked_in_with && <> · checked in with <b>{d.checked_in_with}</b></>}
              </span>
            )}
            <span className="chip">{platformOf(d.name)}</span>
            {blocked && <span className="chip chip-archived">Blocked</span>}
          </div>
        </div>
        {!d.archived && (
          <div className="hero-actions">
            {!busy && (
              <button type="button" className="btn btn-primary" onClick={() => setDialog('take')}>
                Take
              </button>
            )}
            {busy && !mine && (
              d.requested_by_me && !blocked ? (
                <button type="button" className="btn" disabled>
                  Requested
                </button>
              ) : (
                <button
                  type="button"
                  className={'btn ' + (blocked ? 'btn-blocked' : 'btn-primary')}
                  aria-disabled={blocked}
                  onClick={() => (blocked ? toast('Device is blocked', 'error') : setDialog('request'))}
                >
                  Request
                </button>
              )
            )}
            {mine && (
              <>
                <button type="button" className="btn" onClick={() => setDialog('handover')}>
                  Hand over
                </button>
                <button type="button" className="btn btn-primary" onClick={() => setDialog('return')}>
                  Return
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {blocked && (
        <p className="blocked-note" role="status" style={{ marginBottom: 'var(--s5)' }}>
          {mine
            ? 'Blocked: this device is held for you. Only you can hand it over or return it.'
            : 'This device is blocked. Nobody can take or request it right now.'}
        </p>
      )}

      {data.requests.length > 0 && (
        <section className="panel" style={{ marginBottom: 'var(--s5)' }}>
          <div className="panel-head">
            <h2>Waiting for this device</h2>
          </div>
          {data.requests.map((r) => (
            <div className="event" key={r.id}>
              <Avatar name={r.requester_name} small />
              <div>
                <p>
                  <b>{r.requester_name}</b> asked for it{r.message ? ': ' + r.message : ''}
                </p>
                <small title={fullDate(r.created_at)}>{timeAgo(r.created_at)}</small>
              </div>
            </div>
          ))}
        </section>
      )}

      <div className={'two-col blocked-area' + (locked ? ' blocked-area-locked' : '')}>
        <section className="panel">
          <div className="panel-head">
            <h2>Specifications</h2>
          </div>
          <dl className="specs">
            {SPEC_FIELDS.map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd className={d[key] ? '' : 'not-set'}>{d[key] || 'Not added'}</dd>
              </div>
            ))}
          </dl>
          {d.notes && (
            <>
              <h3 style={{ margin: 'var(--s5) 0 var(--s2)' }}>Notes</h3>
              <p style={{ whiteSpace: 'pre-line' }}>{d.notes}</p>
            </>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Last 10 moves</h2>
          </div>
          {data.history.length === 0 ? (
            <p className="empty">This device has not been taken yet.</p>
          ) : (
            data.history.map((e) => <EventRow key={e.id} event={e} />)
          )}
        </section>
      </div>

      {dialog && (
        <DeviceDialog
          kind={dialog}
          device={d}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            load();
          }}
        />
      )}
    </main>
  );
}
