export function platformOf(name = '') {
  return /iphone|ipad|ipod|ios|apple/i.test(name) ? 'iOS' : 'Android';
}

export function initials(name = '') {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  const first = parts[0][0];
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export function timeAgo(iso) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return '';
  const secs = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (secs < 60) return 'just now';
  const mins = Math.floor(secs / 60);
  if (mins < 60) return mins + ' min ago';
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
  const days = Math.floor(hours / 24);
  if (days < 7) return days + (days === 1 ? ' day ago' : ' days ago');
  return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function fullDate(iso) {
  return new Date(iso).toLocaleString(undefined, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}

// Turns a log row into who did it and what happened.
export function describeEvent(h) {
  if (h.type === 'checkout') {
    return {
      actor: h.to_name,
      text: h.purpose === 'home' ? 'took it home' : 'took it to use at the office',
    };
  }
  if (h.type === 'return') {
    return {
      actor: h.from_name,
      // An admin who checks their own device back in just put it back.
      text:
        h.received_name && h.received_by !== h.from_user_id
          ? 'returned it to ' + h.received_name
          : 'put it back on the rack',
    };
  }
  if (h.type === 'handover') {
    return { actor: h.from_name, text: 'handed it to ' + h.to_name };
  }
  return { actor: h.from_name || h.to_name || 'Someone', text: h.type };
}

export function specsOf(d) {
  return [
    ['OS', d.os_version],
    ['Storage', d.storage],
    ['RAM', d.ram],
    ['Chipset', d.chipset],
  ].filter(([, value]) => value);
}

// Taken means someone has it, or an admin blocked it. Either way nobody can take it off the rack.
export function isTaken(d) {
  return Boolean(d.holder_id || d.blocked);
}
