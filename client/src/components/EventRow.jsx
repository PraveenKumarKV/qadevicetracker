import { Link } from 'react-router-dom';
import Avatar from './Avatar.jsx';
import { describeEvent, fullDate, timeAgo } from '../format.js';

// One line of history: who did what, with the device name when asked.
export default function EventRow({ event, showDevice }) {
  const { actor, text } = describeEvent(event);
  return (
    <div className="event">
      <Avatar name={actor} small />
      <div>
        <p>
          <b>{actor}</b> {text}
          {showDevice && (
            <>
              {' '}
              <Link to={'/devices/' + event.device_id}>{event.device_name}</Link>
            </>
          )}
        </p>
        <small title={fullDate(event.created_at)}>{timeAgo(event.created_at)}</small>
      </div>
    </div>
  );
}
