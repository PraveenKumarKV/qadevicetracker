import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { get } from '../api.js';
import EventRow from '../components/EventRow.jsx';

export default function History() {
  const [items, setItems] = useState(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    get('/api/history')
      .then((r) => setItems(r.devices))
      .catch((e) => setError(e.message));
  }, []);

  if (error) return <main className="page"><p className="form-error">{error}</p></main>;
  if (!items) return <main className="page">Loading history</main>;

  const shown = items.filter((i) => i.device.name.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <main className="page">
      <div className="rack-head">
        <h1>History</h1>
        <p>The last 10 moves for every device on the rack.</p>
      </div>
      <div className="toolbar">
        <input
          className="input"
          type="search"
          placeholder="Search devices"
          aria-label="Search devices"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {shown.length === 0 && <p className="empty">No devices match your search.</p>}
      <div className="history-grid">
        {shown.map(({ device, events }) => (
          <section key={device.id} className="panel history-card">
            <h3>
              <span className={'led ' + (device.holder_id || device.blocked ? 'led-busy' : 'led-free')} aria-hidden="true" />
              <Link to={'/devices/' + device.id}>{device.name}</Link>
            </h3>
            {events.length === 0 ? (
              <p className="empty">Not taken yet.</p>
            ) : (
              events.map((e) => <EventRow key={e.id} event={e} />)
            )}
          </section>
        ))}
      </div>
    </main>
  );
}
