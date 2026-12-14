import { initials } from '../format.js';

export default function Avatar({ name, small }) {
  return (
    <span className={'avatar' + (small ? ' avatar-small' : '')} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
