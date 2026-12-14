import { isTaken } from '../format.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../auth.jsx';
import { get } from '../api.js';
import Locker from '../components/Locker.jsx';
import DevicePopup from '../components/DevicePopup.jsx';
import RecentHandovers from '../components/RecentHandovers.jsx';
import DeviceDialog from '../components/DeviceDialog.jsx';
import Metrics, { GatheringDust, isOverdue } from '../components/Metrics.jsx';
import { SORTS, sortDevices } from '../sorting.js';

// Filters the metric tiles can switch on; they have no button of their own.
const TILE_FILTERS = { overdue: 'Out too long', waiting: 'Someone waiting' };
const SORT_KEY = 'deviceRack.sort';

const FILTERS = [
  ['all', 'All'],
  ['free', 'Available'],
  ['busy', 'In use'],
  ['mine', 'Mine'],
];

export default function Home() {
  const { user } = useAuth();
  const [devices, setDevices] = useState(null);
  const [events, setEvents] = useState([]);
  const [filter, setFilter] = useState('all');
  const [metrics, setMetrics] = useState(null);
  // The chosen order is remembered on this computer.
  const [sort, setSort] = useState(() => {
    const saved = window.localStorage.getItem(SORT_KEY);
    return SORTS.some(([key]) => key === saved) ? saved : SORTS[0][0];
  });

  function changeSort(next) {
    setSort(next);
    window.localStorage.setItem(SORT_KEY, next);
  }
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const [openId, setOpenId] = useState(null); // the locker whose door is open
  const [wantId, setWantId] = useState(null); // the locker whose handle was pulled last
  const [movingId, setMovingId] = useState(null); // the one locker whose hand animation is running
  const wantRef = useRef(null);
  wantRef.current = wantId;

  // Asks the open locker to shut. Its hand pushes the door closed and spins the wheel back,
  // then it reports back with onClosed. A locker someone else is waiting on stays wanted.
  function shutAll() {
    setWantId(null);
  }
  const [popupId, setPopupId] = useState(null); // the device whose details pop up
  const [popupFocus, setPopupFocus] = useState(null); // 'waiting' scrolls the pop up to the waiting list
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const [d, r, m] = await Promise.all([
        get('/api/devices'),
        get('/api/handovers/recent?limit=5'),
        get('/api/metrics'),
      ]);
      setDevices(d);
      setEvents(r.events);
      setMetrics(m);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }, []);

  // Refresh every 15 seconds so everyone sees who has what.
  useEffect(() => {
    load();
    const timer = setInterval(load, 15000);
    return () => clearInterval(timer);
  }, [load]);

  // Escape closes the open locker, unless a dialog is open (it handles Escape itself).
  useEffect(() => {
    function onKey(e) {
      if (e.key === 'Escape' && !dialog && !popupId) shutAll();
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [dialog, popupId]);

  if (!devices) {
    return <main className="page">{error ? <p className="form-error">{error}</p> : <p>Loading devices</p>}</main>;
  }

  const outLimit = metrics ? metrics.outLimitDays : 3;
  const filtered = devices.filter((d) => {
    if (filter === 'free' && isTaken(d)) return false;
    if (filter === 'busy' && !isTaken(d)) return false;
    if (filter === 'mine' && d.holder_id !== user.id) return false;
    if (filter === 'overdue' && !isOverdue(d, outLimit)) return false;
    if (filter === 'waiting' && !(d.waiting > 0)) return false;
    const text = (d.name + ' ' + (d.holder_name || '') + ' ' + (d.os_version || '')).toLowerCase();
    return text.includes(query.trim().toLowerCase());
  });

  const shown = sortDevices(filtered, sort);

  const popupDevice = popupId ? devices.find((d) => d.id === popupId) : null;

  return (
    <main className="page">
      <section className="rack-head">
        <h1>Device rack</h1>
        <p>
          Pull a handle to open a locker, then click the device inside. Each move needs a 6 digit code, so the wall
          below is always right.
        </p>
      </section>

      <Metrics
        devices={devices}
        metrics={metrics}
        filter={filter}
        onFilter={setFilter}
      />

      <div className="toolbar">
        <div className="segmented" role="group" aria-label="Filter devices">
          {FILTERS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
              {label}
            </button>
          ))}
        </div>
        <input
          className="input"
          type="search"
          placeholder="Search devices or people"
          aria-label="Search devices or people"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <label className="sort-select">
          <span>Sort by</span>
          <select className="input" value={sort} onChange={(e) => changeSort(e.target.value)}>
            {SORTS.map(([key, label]) => (
              <option key={key} value={key}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {TILE_FILTERS[filter] && (
        <p className="filter-note">
          Showing: <b>{TILE_FILTERS[filter]}</b> ({shown.length})
          <button type="button" className="link-button" onClick={() => setFilter('all')}>
            Show all
          </button>
        </p>
      )}

      <div className="split">
        <section aria-label="Devices">
          {shown.length === 0 && (
            <p className="empty">
              {devices.length === 0
                ? 'No devices yet. An admin can add them under Manage devices.'
                : 'No devices match. Clear the search or pick another filter.'}
            </p>
          )}
          {shown.length > 0 && (
            <div className="vault">
              <div className="vault-grid">
                {shown.map((d) => (
                  <Locker
                    key={d.id}
                    device={d}
                    me={user}
                    open={openId === d.id}
                    wanted={wantId === d.id}
                    // Waits while another locker is moving or still open: that door is shut by hand first.
                    canStart={(movingId === null || movingId === d.id) && (openId === null || openId === d.id)}
                    onRequest={() => {
                      // Pulling a new handle shuts the open door (by hand) and stops a locker that is still opening.
                      setWantId(d.id);
                    }}
                    onClosed={() => setOpenId((prev) => (prev === d.id ? null : prev))}
                    onOpened={() => setOpenId((prev) => (wantRef.current === d.id ? d.id : prev))}
                    onBusy={(moving) => setMovingId((prev) => (moving ? d.id : prev === d.id ? null : prev))}
                    onToggle={shutAll}
                    onOpenDetails={(focus) => {
                      setPopupFocus(focus || null);
                      setPopupId(d.id);
                    }}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
        <aside className="side">
          <RecentHandovers events={events} />
          <GatheringDust
            metrics={metrics}
            onOpenDevice={(id) => {
              setPopupFocus(null);
              setPopupId(id);
            }}
          />
        </aside>
      </div>

      {popupDevice && (
        <DevicePopup
          device={popupDevice}
          me={user}
          focus={popupFocus}
          onClose={() => setPopupId(null)}
          onAction={(kind, device, receiver) => {
            setPopupId(null);
            setDialog({ kind, device, receiver });
          }}
        />
      )}

      {dialog && (
        <DeviceDialog
          kind={dialog.kind}
          device={dialog.device}
          presetReceiver={dialog.receiver}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            shutAll();
            load();
          }}
        />
      )}
    </main>
  );
}
