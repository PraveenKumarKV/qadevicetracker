import { Link } from 'react-router-dom';
import EventRow from './EventRow.jsx';

// The five most recent moves, shown on the home page.
export default function RecentHandovers({ events }) {
  return (
    <section className="panel" aria-labelledby="recent-title">
      <div className="panel-head">
        <h2 id="recent-title">Recent handovers</h2>
        <Link to="/history">Read more</Link>
      </div>
      {events.length === 0 ? (
        <p className="empty">Nothing has moved yet. The first device taken will show up here.</p>
      ) : (
        events.map((e) => <EventRow key={e.id} event={e} showDevice />)
      )}
    </section>
  );
}
