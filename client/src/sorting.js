import { platformOf, isTaken } from './format.js';

// The ways the locker wall can be ordered. The first one is the default.
export const SORTS = [
  ['available', 'Available first'],
  ['locker', 'Locker number'],
  ['platform', 'Platform'],
  ['longest', 'Out the longest'],
  ['requested', 'Most requested'],
];

const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
const isTablet = (name = '') => /ipad|tab\b|tablet/i.test(name);

// iPhones, then Android phones, then tablets.
function platformRank(d) {
  if (isTablet(d.name)) return 2;
  return platformOf(d.name) === 'iOS' ? 0 : 1;
}

const takenTime = (d) => (d.taken_at ? new Date(d.taken_at).getTime() : Infinity);

export function sortDevices(list, sort) {
  const out = [...list];
  switch (sort) {
    case 'locker':
      return out.sort((a, b) => a.id - b.id);
    case 'platform':
      return out.sort((a, b) => platformRank(a) - platformRank(b) || byName(a, b));
    case 'longest':
      // Taken devices, held the longest first; devices on the rack after them.
      return out.sort((a, b) => takenTime(a) - takenTime(b) || byName(a, b));
    case 'requested':
      return out.sort((a, b) => (b.waiting || 0) - (a.waiting || 0) || isTaken(a) - isTaken(b) || byName(a, b));
    case 'available':
    default:
      return out.sort((a, b) => isTaken(a) - isTaken(b) || byName(a, b));
  }
}

export { isTablet };
