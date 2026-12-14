import { useState } from 'react';
import { platformOf } from '../format.js';

// The device's uploaded photo, or a simple drawing when it has none:
// a phone, or a tablet when the name says so.
// When `ghost` is true the device is out of the rack, so it shows faded.
export default function DeviceArt({ name, ghost, id, photo }) {
  const [broken, setBroken] = useState(null);
  if (id && photo && broken !== photo) {
    return (
      <img
        className={'device-art device-photo' + (ghost ? ' device-photo-ghost' : '')}
        src={'/api/devices/' + id + '/photo?v=' + encodeURIComponent(photo)}
        alt=""
        onError={() => setBroken(photo)}
      />
    );
  }
  const tablet = /ipad|tab\b|tablet/i.test(name);
  const ios = platformOf(name) === 'iOS';
  const body = ghost ? 'none' : '#2b3944';
  const stroke = ghost ? '#6b7c89' : '#4a5b68';
  const screen = ghost ? 'none' : '#dfe7fb';
  const dash = ghost ? '4 4' : undefined;

  if (tablet) {
    return (
      <svg className="device-art" width="104" height="132" viewBox="0 0 104 132" aria-hidden="true">
        <rect x="2" y="2" width="100" height="128" rx="10" fill={body} stroke={stroke} strokeWidth="2" strokeDasharray={dash} />
        {!ghost && <rect x="9" y="9" width="86" height="114" rx="4" fill={screen} />}
        {!ghost && <circle cx="52" cy="5.5" r="1.4" fill="#6b7c89" />}
        {!ghost && <rect x="18" y="24" width="68" height="8" rx="2" fill="#b9c8f2" />}
        {!ghost && <rect x="18" y="40" width="48" height="6" rx="2" fill="#c9d5f5" />}
      </svg>
    );
  }

  return (
    <svg className="device-art" width="64" height="124" viewBox="0 0 64 124" aria-hidden="true">
      <rect x="2" y="2" width="60" height="120" rx="12" fill={body} stroke={stroke} strokeWidth="2" strokeDasharray={dash} />
      {!ghost && <rect x="6" y="6" width="52" height="112" rx="8" fill={screen} />}
      {!ghost && ios && <rect x="21" y="6" width="22" height="6" rx="3" fill="#2b3944" />}
      {!ghost && !ios && <circle cx="32" cy="13" r="2.8" fill="#2b3944" />}
      {!ghost && <rect x="13" y="30" width="38" height="8" rx="2" fill="#b9c8f2" />}
      {!ghost && <rect x="13" y="44" width="28" height="6" rx="2" fill="#c9d5f5" />}
    </svg>
  );
}
