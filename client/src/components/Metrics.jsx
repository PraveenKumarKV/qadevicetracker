import { Link } from 'react-router-dom';
import { platformOf, isTaken } from '../format.js';
import { isTablet } from '../sorting.js';

const DAY = 24 * 60 * 60 * 1000;

export function isOverdue(device, limitDays) {
  return Boolean(device.holder_id && device.taken_at && Date.now() - new Date(device.taken_at).getTime() > limitDays * DAY);
}

const kindOf = (d) => (isTablet(d.name) ? 'tablet' : platformOf(d.name) === 'iOS' ? 'iPhone' : 'Android phone');

// A tile that filters the wall when clicked. `active` shows it is the filter in use.
function Tile({ label, value, detail, tone, active, onClick, to }) {
  const body = (
    <>
      <span className="metric-label">{label}</span>
      <span className="metric-value">{value}</span>
      <span className="metric-detail">{detail}</span>
    </>
  );
  const cls = 'metric' + (tone ? ' metric-' + tone : '') + (active ? ' metric-active' : '');
  if (to) {
    return (
      <Link className={cls} to={to}>
        {body}
      </Link>
    );
  }
  return (
    <button type="button" className={cls} aria-pressed={Boolean(active)} onClick={onClick}>
      {body}
    </button>
  );
}

function daysSince(iso) {
  return Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
}

// One compact strip of live numbers above the locker wall. A slim warning line appears
// under it only when a kind of device is running out.
export default function Metrics({ devices, metrics, filter, onFilter }) {
  const limit = metrics ? metrics.outLimitDays : 3;
  const free = devices.filter((d) => !isTaken(d));
  const taken = devices.filter((d) => isTaken(d));
  const home = taken.filter((d) => d.taken_for === 'home').length;
  const overdue = taken.filter((d) => isOverdue(d, limit));
  const waitingDevices = devices.filter((d) => d.waiting > 0);
  const waitingPeople = waitingDevices.reduce((n, d) => n + d.waiting, 0);
  const freeIos = free.filter((d) => platformOf(d.name) === 'iOS').length;
  const freeAndroid = free.length - freeIos;

  // Coverage: which kinds of device have none or only one free.
  const kinds = ['iPhone', 'Android phone', 'tablet'];
  const coverage = kinds
    .map((k) => ({ kind: k, total: devices.filter((d) => kindOf(d) === k).length, free: free.filter((d) => kindOf(d) === k).length }))
    // none free, or just one free out of several
    .filter((c) => c.total > 0 && (c.free === 0 || (c.free === 1 && c.total > 1)));

  const week = metrics ? metrics.handoversThisWeek : null;
  const lastWeek = metrics ? metrics.handoversLastWeek : null;
  let weekDetail = 'Last 7 days';
  if (week !== null) {
    const diff = week - lastWeek;
    weekDetail =
      diff === 0 ? 'Same as the week before' : Math.abs(diff) + (diff > 0 ? ' more' : ' fewer') + ' than the week before';
  }

  const toggle = (key) => onFilter(filter === key ? 'all' : key);

  return (
    <section className="metrics" aria-label="Rack at a glance">
      <div className="metric-strip">
        <Tile
          label="Available now"
          value={free.length + ' of ' + devices.length}
          detail={freeIos + ' iOS · ' + freeAndroid + ' Android'}
          tone="free"
          active={filter === 'free'}
          onClick={() => toggle('free')}
        />
        <Tile
          label="In use"
          value={taken.length}
          detail={taken.length - home + ' at the office · ' + home + ' at home'}
          tone="busy"
          active={filter === 'busy'}
          onClick={() => toggle('busy')}
        />
        <Tile
          label="Out too long"
          value={overdue.length}
          detail={'Held over ' + limit + ' day' + (limit === 1 ? '' : 's')}
          tone={overdue.length ? 'alert' : null}
          active={filter === 'overdue'}
          onClick={() => toggle('overdue')}
        />
        <Tile
          label="People waiting"
          value={waitingPeople}
          detail={waitingDevices.length ? 'For ' + waitingDevices.length + ' device' + (waitingDevices.length > 1 ? 's' : '') : 'Nobody is waiting'}
          tone={waitingPeople ? 'busy' : null}
          active={filter === 'waiting'}
          onClick={() => toggle('waiting')}
        />
        <Tile label="Handovers this week" value={week === null ? '…' : week} detail={weekDetail} to="/history" />
      </div>

      {coverage.length > 0 && (
        <p className="metric-banner" role="status">
          <span className="metric-banner-icon" aria-hidden="true">!</span>
          {coverage.map((c, i) => (
            <span key={c.kind}>
              {i > 0 && <span className="metric-banner-sep"> · </span>}
              {c.free === 0 ? (
                <>
                  <b>No {c.kind} free</b> right now
                </>
              ) : (
                <>
                  <b>Only 1 {c.kind} free</b> out of {c.total}
                </>
              )}
            </span>
          ))}
        </p>
      )}
    </section>
  );
}

// Devices on the rack nobody has taken in a while. Sits under Recent handovers.
export function GatheringDust({ metrics, onOpenDevice }) {
  const idle = metrics ? metrics.idle : [];
  return (
    <section className="panel dust-panel" aria-labelledby="dust-title">
      <div className="panel-head">
        <h2 id="dust-title">Gathering dust</h2>
        {metrics && idle.length > 0 && <span className="cell-empty">{idle.length} idle</span>}
      </div>
      {!metrics ? (
        <p className="cell-empty">Loading</p>
      ) : idle.length === 0 ? (
        <p className="dust-ok">Every device on the rack was taken in the last {metrics.idleDays} days.</p>
      ) : (
        <ul className="dust-list">
          {idle.slice(0, 5).map((d) => (
            <li key={d.id}>
              <button type="button" className="link-button" onClick={() => onOpenDevice(d.id)}>
                {d.name}
              </button>
              <span>{d.last_taken ? daysSince(d.last_taken) + ' days idle' : 'Never taken'}</span>
            </li>
          ))}
          {idle.length > 5 && <li className="cell-empty">and {idle.length - 5} more</li>}
        </ul>
      )}
    </section>
  );
}
