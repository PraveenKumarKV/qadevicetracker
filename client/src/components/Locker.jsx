import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import DeviceArt from './DeviceArt.jsx';
import { isTaken, platformOf, specsOf } from '../format.js';
import { HAND_POSES, HandPhoto } from './Hand.jsx';
import { playAccepted, playBolts, playClose, playCreak, playDial, playKey, playLatch } from '../sound.js';

// The unlock sequence, in milliseconds from the click:
// the hand types a code on the keypad, turns the wheel, the bolts slide back, it moves to the
// bar handle, grips it and pulls the door ajar, then lets go while the door swings open.
const KEY_STEP = 230; // one key: move to it, press, lift
const CODE_LENGTH = 4;
const T = (() => {
  const t = { reach: 380 };
  t.keys = t.reach + KEY_STEP * (CODE_LENGTH + 1); // the code, then #
  t.accepted = t.keys + 140;
  t.toWheel = t.accepted + 400;
  t.turn = t.toWheel + 850;
  t.bolts = t.turn + 150;
  t.move = t.bolts + 450;
  t.grip = t.move + 100;
  t.pull = t.grip + 550;
  t.leave = t.pull + 350;
  return t;
})();
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const WHEEL_TURN = 120; // degrees the wheel turns to unlock
const SPOKE_GRIP = 22; // px from the wheel centre to where the hand holds a spoke
const DOOR_AJAR = 24; // degrees the hand pulls the door before letting go
const ABORT_MS = 450; // spinning the wheel back when another locker is pulled mid-sequence
const DOOR_OPEN = 94; // degrees, matching .locker-open .door in the stylesheet
// The closing sequence: the open palm pushes the door by its edge until it is nearly shut,
// the hand takes the bar and closes it on the latch, then turns the wheel back to lock it.
const C = (() => {
  const c = { reach: 320 };
  c.push = c.reach + 550;
  c.regrip = c.push + 200;
  c.shut = c.regrip + 260;
  c.toWheel = c.shut + 360;
  c.turn = c.toWheel + 600;
  c.bolts = c.turn + 120;
  c.leave = c.bolts + 300;
  return c;
})();
const ARM_W = 22; // forearm width, matching the wrist in the hand photos
const ARM_TUCK = 12; // px the sleeve reaches up under the photo
// From the grip point to where the forearm leaves each photo.
const WRIST_FROM_GRIP = Object.fromEntries(
  Object.entries(HAND_POSES).map(([name, p]) => [name, { x: p.wrist.x - p.grip.x, y: p.wrist.y - p.grip.y }])
);

const easeOut = (t) => 1 - Math.pow(1 - t, 3);
const easeIn = (t) => t * t;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp01 = (t) => Math.min(1, Math.max(0, t));
const mix = (a, b, k) => a + (b - a) * k;
const deg = (rad) => (rad * 180) / Math.PI;
const rad = (d) => (d * Math.PI) / 180;
// The rotation that points the hand's wrist from `from` toward `to`.
const aim = (from, to) => deg(Math.atan2(-(to.x - from.x), to.y - from.y));

// A chrome three spoke wheel, like the handle on a safe.
function Wheel() {
  const spokes = [0, 120, 240];
  return (
    <svg className="wheel-art" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="chrome" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.45" stopColor="#aeb8c0" />
          <stop offset="1" stopColor="#eef2f4" />
        </linearGradient>
      </defs>
      {spokes.map((a) => (
        <g key={a} transform={'rotate(' + a + ' 50 50)'}>
          <rect x="45.5" y="6" width="9" height="46" rx="4.5" fill="url(#chrome)" stroke="#6f7c86" strokeWidth="1" />
          <circle cx="50" cy="9" r="7" fill="url(#chrome)" stroke="#6f7c86" strokeWidth="1" />
        </g>
      ))}
      <circle cx="50" cy="50" r="19" fill="url(#chrome)" stroke="#6f7c86" strokeWidth="1.2" />
      <circle cx="50" cy="50" r="11" fill="#14181c" />
      <circle cx="50" cy="50" r="4" fill="#4a5963" />
    </svg>
  );
}

// One locker in the wall, styled like a safe.
// Pulling the handle: a hand turns the wheel, then pulls the door open by its bar handle.
// Inside you see the device. Clicking the device opens its details.
// Only one locker opens at a time. The page says which locker the person last asked for
// (`wanted`) and whether this one may start (`canStart`, false while another is still moving).
// If another handle is pulled mid-sequence, this one undoes itself quickly and lets that one go.
export default function Locker({ device, me, open, wanted, canStart, onRequest, onOpened, onClosed, onBusy, onToggle, onOpenDetails }) {
  const busy = isTaken(device);
  const mine = Boolean(device.holder_id) && device.holder_id === me.id;
  const blocked = Boolean(device.blocked);
  // Blocked and not yours: the locker shows greyed out, but you can still look inside.
  const locked = blocked && !mine;
  const keySpecs = specsOf(device).filter(([label]) => label === 'Storage' || label === 'RAM');
  const number = String(device.id).padStart(2, '0');
  const holder = mine ? 'you' : device.holder_name;
  const doorText = device.holder_id ? 'With ' + holder : busy ? 'Taken' : 'Available';

  const [turning, setTurning] = useState(false);
  const [closing, setClosing] = useState(false); // the hand is shutting the door and locking it
  const [pulled, setPulled] = useState(false); // opened by the hand, so the door keeps moving without a pause
  const lockerRef = useRef(null);
  const doorRef = useRef(null);
  const edgeRef = useRef(null);
  const wheelBoxRef = useRef(null);
  const barRef = useRef(null);
  const spinRef = useRef(null);
  const layerRef = useRef(null);
  const armRef = useRef(null);
  const handRef = useRef(null);
  const fistRef = useRef(null);
  const openHandRef = useRef(null);
  const pointRef = useRef(null);
  const keypadRef = useRef(null);
  const wantedRef = useRef(wanted);
  const openedRef = useRef(onOpened);
  const busyRef = useRef(onBusy);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;
  const shutByHand = useRef(false);
  wantedRef.current = wanted;
  openedRef.current = onOpened;
  busyRef.current = onBusy;

  function pull() {
    if (turning || open) return;
    onRequest();
  }

  // Start once this is the locker the person wants and no other locker is still moving.
  useEffect(() => {
    if (!wanted || !canStart || turning || open) return;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) {
      playLatch();
      onOpened();
      return;
    }
    onBusy(true);
    setTurning(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, canStart, turning, open]);

  // Keeps the wheel in step with the door when nothing is animating.
  useEffect(() => {
    const el = spinRef.current;
    if (!el || turning || closing) return;
    el.style.transition = open ? 'none' : 'transform 0.9s cubic-bezier(0.4, 0.1, 0.3, 1)';
    el.style.transform = open ? 'rotate(' + WHEEL_TURN + 'deg)' : 'rotate(0deg)';
  }, [open, turning, closing]);

  // The hand left the door ajar: hand it back to the stylesheet in the same frame the door is
  // marked open, so it swings on from where the hand let go.
  useLayoutEffect(() => {
    const door = doorRef.current;
    // Open: hand the door back to the stylesheet. Shut by hand: the door already sits at 0 degrees
    // inline, so clearing it once it is no longer marked open leaves it where it is.
    if (door && door.style.transform && (open ? !closing : true)) {
      door.style.transform = '';
      door.style.transition = '';
    }
    if (!open) setPulled(false);
  }, [open, closing]);

  // The sound of the door shutting, however it was closed.
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open && !shutByHand.current) playClose(950);
    shutByHand.current = false;
    wasOpen.current = open;
  }, [open]);

  // Shut by hand once nobody wants this locker open any more (Close door, Escape, or another handle).
  useEffect(() => {
    if (!open || wanted || closing || turning) return;
    const calm = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calm) {
      onClosed();
      return;
    }
    onBusy(true);
    setClosing(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, wanted, closing, turning]);

  // The closing sequence, frame by frame like the unlock.
  useEffect(() => {
    if (!closing) return undefined;
    const locker = lockerRef.current;
    const door = doorRef.current;
    const spin = spinRef.current;
    const layer = layerRef.current;
    const arm = armRef.current;
    const hand = handRef.current;
    const keypad = keypadRef.current;
    const poses = { open: openHandRef.current, point: pointRef.current, fist: fistRef.current };
    const centre = (el) => {
      const r = el.getBoundingClientRect();
      const l = locker.getBoundingClientRect();
      return { x: r.left + r.width / 2 - l.left, y: r.top + r.height / 2 - l.top };
    };
    const facing = (pose, g, shoulder) => {
      const w = WRIST_FROM_GRIP[pose];
      return aim(g, shoulder) - deg(Math.atan2(-w.x, w.y));
    };
    const edge = edgeRef.current;
    const setDoor = (a) => {
      door.style.transform = 'rotateY(' + a + 'deg)';
      // the door's thickness shows only while it is off the frame
      edge.style.opacity = a > 0.5 ? '1' : '0';
    };

    door.style.transition = 'none';
    spin.style.transition = 'none';
    setDoor(DOOR_OPEN);
    spin.style.transform = 'rotate(' + WHEEL_TURN + 'deg)';
    // The wheel sits on the door, so where it is depends on how far the door is open.
    // Measure it only once the door is shut (first asked for after the latch), never while it is swung out.
    let wheel = null;
    const wheelAt = () => {
      if (!wheel) wheel = centre(wheelBoxRef.current);
      return wheel;
    };
    const spoke = (a) => ({
      x: wheelAt().x + SPOKE_GRIP * Math.sin(rad(a)),
      y: wheelAt().y - SPOKE_GRIP * Math.cos(rad(a)),
    });
    const atWheel = () => ({ x: wheelAt().x + 45, y: wheelAt().y + 135 });
    const wheelTilt = (a) => facing('fist', spoke(a), atWheel()) + a * 0.06;
    // Pushing the open door: the person stands in front of it, a little to the right.
    const edgeAt = () => centre(edgeRef.current);
    const shoulderFor = (p) => ({ x: p.x + 60, y: p.y + 140 });
    const pushTilt = (p) => facing('open', p, shoulderFor(p)) - 10;
    const barTilt = (p) => facing('fist', p, { x: p.x + 150, y: p.y + 55 }) - 12;

    const start = performance.now();
    const fired = {};
    const once = (key, fn) => {
      if (!fired[key]) {
        fired[key] = true;
        fn();
      }
    };
    let finished = false;
    let raf;

    function frame(now) {
      const t = now - start;
      let g;
      let tilt;
      let shoulder;
      let pose = 'fist';
      let alpha = 1;
      let wheelAngle = WHEEL_TURN;

      if (t < C.reach) {
        // reach up to the free edge of the open door, palm first
        const k = easeOut(t / C.reach);
        const e = edgeAt();
        g = { x: e.x + 70 * (1 - k), y: e.y + 100 * (1 - k) };
        tilt = pushTilt(e) + 12 * (1 - k);
        shoulder = shoulderFor(e);
        pose = 'open';
        alpha = Math.min(1, k * 2.2);
      } else if (t < C.push) {
        // push it round until it is nearly shut, the palm riding on the edge
        once('creak', () => playCreak(C.push - C.reach));
        const u = easeInOut((t - C.reach) / (C.push - C.reach));
        setDoor(mix(DOOR_OPEN, DOOR_AJAR, u));
        const e = edgeAt();
        g = e;
        tilt = pushTilt(e);
        shoulder = shoulderFor(e);
        pose = 'open';
      } else if (t < C.regrip) {
        // let go of the edge and take hold of the bar
        setDoor(DOOR_AJAR);
        const u = easeInOut((t - C.push) / (C.regrip - C.push));
        const e = edgeAt();
        const b = centre(barRef.current);
        g = { x: mix(e.x, b.x, u), y: mix(e.y, b.y, u) - 8 * Math.sin(Math.PI * u) };
        tilt = mix(pushTilt(e), barTilt(b), u);
        shoulder = { x: mix(shoulderFor(e).x, b.x + 150, u), y: mix(shoulderFor(e).y, b.y + 55, u) };
        pose = u < 0.75 ? 'open' : 'fist';
      } else if (t < C.shut) {
        // close it onto the latch
        const u = easeIn((t - C.regrip) / (C.shut - C.regrip));
        setDoor(DOOR_AJAR * (1 - u));
        const b = centre(barRef.current);
        g = b;
        tilt = barTilt(b) + 10 * (1 - u);
        shoulder = { x: b.x + 150, y: b.y + 55 };
      } else if (t < C.toWheel) {
        once('shut', () => {
          setDoor(0);
          playLatch();
        });
        // across to the wheel, opening and closing round the spoke
        const u = easeInOut((t - C.shut) / (C.toWheel - C.shut));
        const b = centre(barRef.current);
        const to = spoke(WHEEL_TURN);
        g = { x: mix(b.x, to.x, u), y: mix(b.y, to.y, u) - 16 * Math.sin(Math.PI * u) };
        tilt = mix(barTilt(b), wheelTilt(WHEEL_TURN), u);
        shoulder = { x: mix(b.x + 150, atWheel().x, u), y: mix(b.y + 55, atWheel().y, u) };
        pose = u < 0.1 || u > 0.88 ? 'fist' : 'open';
      } else if (t < C.turn) {
        // spin the wheel back the other way to lock it
        once('dial', () => playDial(C.turn - C.toWheel, 6));
        wheelAngle = WHEEL_TURN * (1 - easeInOut((t - C.toWheel) / (C.turn - C.toWheel)));
        g = spoke(wheelAngle);
        tilt = wheelTilt(wheelAngle);
        shoulder = atWheel();
      } else if (t < C.bolts) {
        // the bolts slide home and the keypad goes back to standby
        once('bolts', () => {
          playBolts();
          keypad.classList.remove('keypad-ok');
        });
        wheelAngle = 0;
        g = spoke(0);
        tilt = wheelTilt(0);
        shoulder = atWheel();
      } else {
        // let go and drop away
        const k = easeIn(clamp01((t - C.bolts) / (C.leave - C.bolts)));
        const from = spoke(0);
        wheelAngle = 0;
        g = { x: from.x + 60 * k, y: from.y + 90 * k };
        tilt = wheelTilt(0) + 12 * k;
        shoulder = atWheel();
        pose = 'open';
        alpha = 1 - k;
      }

      spin.style.transform = 'rotate(' + wheelAngle + 'deg)';
      layer.style.opacity = String(alpha);
      Object.keys(poses).forEach((name) => {
        poses[name].style.opacity = name === pose ? '1' : '0';
      });
      hand.style.transform = 'translate(' + g.x + 'px,' + g.y + 'px) rotate(' + tilt + 'deg)';
      const w0 = WRIST_FROM_GRIP[pose];
      const len = Math.hypot(w0.x, w0.y);
      const w = { x: (w0.x * (len - ARM_TUCK)) / len, y: (w0.y * (len - ARM_TUCK)) / len };
      const c = Math.cos(rad(tilt));
      const n = Math.sin(rad(tilt));
      const wrist = { x: g.x + (w.x * c - w.y * n), y: g.y + (w.x * n + w.y * c) };
      arm.style.height = Math.hypot(shoulder.x - wrist.x, shoulder.y - wrist.y) + 'px';
      arm.style.transform =
        'translate(' + (wrist.x - ARM_W / 2) + 'px,' + wrist.y + 'px) rotate(' + aim(wrist, shoulder) + 'deg)';

      if (t < C.leave) {
        raf = requestAnimationFrame(frame);
      } else {
        finished = true;
        layer.style.opacity = '0';
        edge.style.opacity = '';
        shutByHand.current = true;
        setClosing(false);
        closedRef.current();
        busyRef.current(false);
      }
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      layer.style.opacity = '0';
      if (!finished) {
        // Removed from the page mid-close (a filter changed): leave it shut and free the wall.
        door.style.transform = '';
        door.style.transition = '';
        edge.style.opacity = '';
        spin.style.transform = 'rotate(0deg)';
        closedRef.current();
        busyRef.current(false);
      }
    };
  }, [closing]);

  // The unlock sequence, drawn frame by frame so the hand, keypad, wheel and door stay in step.
  useEffect(() => {
    if (!turning) return undefined;
    const locker = lockerRef.current;
    const door = doorRef.current;
    const spin = spinRef.current;
    const layer = layerRef.current;
    const arm = armRef.current;
    const hand = handRef.current;
    const keypad = keypadRef.current;
    const edge = edgeRef.current;
    const poses = { open: openHandRef.current, point: pointRef.current, fist: fistRef.current };

    const centre = (el) => {
      const r = el.getBoundingClientRect();
      const l = locker.getBoundingClientRect();
      return { x: r.left + r.width / 2 - l.left, y: r.top + r.height / 2 - l.top };
    };
    // A new code every time: four random digits, then #.
    const code = Array.from({ length: CODE_LENGTH }, () => String(Math.floor(Math.random() * 10)));
    code.push('#');
    const keyEls = code.map((k) => keypad.querySelector('[data-key="' + (k === '#' ? 'hash' : k) + '"]'));
    const keyAt = keyEls.map(centre);
    const pad = centre(keypad);
    const wheel = centre(wheelBoxRef.current);
    const bar = centre(barRef.current);
    // Where the person's shoulder would be: low and to the right, in front of the locker.
    const shoulderAtPad = { x: pad.x + 30, y: pad.y + 125 };
    const shoulderAtWheel = { x: wheel.x + 45, y: wheel.y + 135 };
    const shoulderAtBar = { x: bar.x + 150, y: bar.y + 55 };
    const spoke = (a) => ({
      x: wheel.x + SPOKE_GRIP * Math.sin(rad(a)),
      y: wheel.y - SPOKE_GRIP * Math.cos(rad(a)),
    });
    // Turns a pose so its forearm points at the shoulder.
    const facing = (pose, g, shoulder) => {
      const w = WRIST_FROM_GRIP[pose];
      return aim(g, shoulder) - deg(Math.atan2(-w.x, w.y));
    };
    const keyTilt = (g) => facing('point', g, shoulderAtPad) - 8;
    // The wrist twists with the wheel while the forearm stays pointed at the shoulder.
    const wheelTilt = (a) => facing('fist', spoke(a), shoulderAtWheel) + a * 0.06;
    // Knuckles close to upright along the bar, with only a small bend at the wrist.
    const barTilt = facing('fist', bar, shoulderAtBar) - 12;

    spin.style.transition = 'none';
    door.style.transition = 'none';
    keypad.classList.remove('keypad-ok');
    const start = performance.now();
    const fired = {};
    const once = (key, fn) => {
      if (!fired[key]) {
        fired[key] = true;
        fn();
      }
    };
    let letGo = null;
    let abort = null; // set when another locker was pulled before this one finished
    let last = null; // where everything was on the previous frame, for undoing it
    let finished = false;
    let raf;

    function frame(now) {
      const t = now - start;
      let g; // where the fingertip or fist is
      let tilt; // hand rotation, degrees
      let shoulder;
      let pose = 'fist';
      let press = 0; // 0 to 1, how far the finger is pushing a key
      let alpha = 1;
      let wheelAngle = WHEEL_TURN;
      let doorAngle = 0;
      let abortK = 0;

      // Another locker was pulled: spin the wheel back quickly, shut the door, and take the hand away.
      if (!abort && !letGo && last && !wantedRef.current) {
        abort = { start: now, ...last };
        keyEls.forEach((el) => el.classList.remove('key-down'));
        keypad.classList.remove('keypad-ok');
        if (last.wheelAngle > 8) playDial(ABORT_MS * 0.75, 3);
      }

      if (abort) {
        abortK = clamp01((now - abort.start) / ABORT_MS);
        const back = 1 - easeOut(abortK);
        wheelAngle = abort.wheelAngle * back;
        doorAngle = abort.doorAngle * back;
        door.style.transform = 'rotateY(' + doorAngle + 'deg)';
        if (abort.onWheel) {
          // still holding the spoke: turn it back the other way, then let go
          g = spoke(wheelAngle);
          tilt = wheelTilt(wheelAngle);
          shoulder = shoulderAtWheel;
          alpha = abortK < 0.7 ? 1 : 1 - (abortK - 0.7) / 0.3;
        } else {
          const d = easeIn(abortK);
          g = { x: abort.g.x + 60 * d, y: abort.g.y + 80 * d };
          tilt = abort.tilt + 10 * d;
          shoulder = abort.shoulder;
          pose = 'open';
          alpha = 1 - abortK;
        }
      } else if (t < T.reach) {
        // reach in from below toward the first key, the index finger coming out
        const k = easeOut(t / T.reach);
        g = { x: keyAt[0].x + 70 * (1 - k), y: keyAt[0].y + 100 * (1 - k) - 6 };
        tilt = keyTilt(keyAt[0]) + 12 * (1 - k);
        shoulder = shoulderAtPad;
        pose = k > 0.55 ? 'point' : 'open';
        alpha = Math.min(1, k * 2.2);
        wheelAngle = 0;
      } else if (t < T.keys) {
        // tap each key in turn: glide over, press, lift
        const i = Math.min(code.length - 1, Math.floor((t - T.reach) / KEY_STEP));
        const u = (t - T.reach - i * KEY_STEP) / KEY_STEP;
        const from = i === 0 ? keyAt[0] : keyAt[i - 1];
        const to = keyAt[i];
        const m = easeInOut(clamp01(u / 0.5));
        g = { x: mix(from.x, to.x, m), y: mix(from.y, to.y, m) - 6 * Math.sin(Math.PI * m) - 3 * (1 - clamp01(u / 0.5)) };
        if (u >= 0.5) {
          press = u < 0.72 ? easeOut((u - 0.5) / 0.22) : 1 - easeIn((u - 0.72) / 0.28);
          once('key' + i, () => {
            playKey(code[i]);
            keyEls[i].classList.add('key-down');
          });
          if (u > 0.78) keyEls[i].classList.remove('key-down');
        }
        tilt = keyTilt(g);
        shoulder = shoulderAtPad;
        pose = 'point';
        wheelAngle = 0;
      } else if (t < T.accepted) {
        // the keypad accepts the code
        once('accepted', () => {
          keyEls.forEach((el) => el.classList.remove('key-down'));
          keypad.classList.add('keypad-ok');
          playAccepted();
        });
        g = keyAt[code.length - 1];
        g = { x: g.x, y: g.y - 6 };
        tilt = keyTilt(g);
        shoulder = shoulderAtPad;
        pose = 'point';
        wheelAngle = 0;
      } else if (t < T.toWheel) {
        // up to the wheel, the hand opening and closing round the top spoke
        const u = easeInOut((t - T.accepted) / (T.toWheel - T.accepted));
        const from = keyAt[code.length - 1];
        const to = spoke(0);
        g = { x: mix(from.x, to.x, u), y: mix(from.y - 6, to.y, u) - 10 * Math.sin(Math.PI * u) };
        tilt = mix(keyTilt(from), wheelTilt(0), u);
        shoulder = { x: mix(shoulderAtPad.x, shoulderAtWheel.x, u), y: mix(shoulderAtPad.y, shoulderAtWheel.y, u) };
        pose = u < 0.15 ? 'point' : u < 0.88 ? 'open' : 'fist';
        wheelAngle = 0;
      } else if (t < T.turn) {
        // turn the wheel, with a little resistance at the start
        once('dial', () => playDial(T.turn - T.toWheel, 6));
        wheelAngle = WHEEL_TURN * easeInOut((t - T.toWheel) / (T.turn - T.toWheel));
        g = spoke(wheelAngle);
        tilt = wheelTilt(wheelAngle);
        shoulder = shoulderAtWheel;
      } else if (t < T.bolts) {
        // hold still while the bolts slide back
        once('bolts', playBolts);
        g = spoke(WHEEL_TURN);
        tilt = wheelTilt(WHEEL_TURN);
        shoulder = shoulderAtWheel;
      } else if (t < T.move) {
        // let go of the wheel and move across to the bar handle, lifting slightly
        const u = easeInOut((t - T.bolts) / (T.move - T.bolts));
        const from = spoke(WHEEL_TURN);
        g = { x: mix(from.x, bar.x, u), y: mix(from.y, bar.y, u) - 16 * Math.sin(Math.PI * u) };
        tilt = mix(wheelTilt(WHEEL_TURN), barTilt, u);
        shoulder = { x: mix(shoulderAtWheel.x, shoulderAtBar.x, u), y: mix(shoulderAtWheel.y, shoulderAtBar.y, u) };
        pose = u < 0.06 || u > 0.9 ? 'fist' : 'open';
      } else if (t < T.grip) {
        // close the fist around the bar
        once('latch', playLatch);
        g = bar;
        tilt = barTilt;
        shoulder = shoulderAtBar;
      } else if (t < T.pull) {
        // pull: the door comes away from the frame and the hand moves with the bar
        once('creak', () => playCreak(1500));
        const u = easeInOut((t - T.grip) / (T.pull - T.grip));
        doorAngle = DOOR_AJAR * u;
        door.style.transform = 'rotateY(' + doorAngle + 'deg)';
        g = centre(barRef.current);
        tilt = barTilt + 10 * u;
        shoulder = shoulderAtBar;
      } else {
        // let go, the door swings on by itself, and the hand drops away
        if (!letGo) {
          letGo = { g: centre(barRef.current), tilt: barTilt + 10 };
          setPulled(true);
          openedRef.current();
        }
        const k = easeIn(clamp01((t - T.pull) / (T.leave - T.pull)));
        g = { x: letGo.g.x + 70 * k, y: letGo.g.y + 90 * k };
        tilt = letGo.tilt + 12 * k;
        shoulder = shoulderAtBar;
        pose = 'open';
        alpha = 1 - k;
      }

      if (abort || t < T.pull) spin.style.transform = 'rotate(' + wheelAngle + 'deg)';
      // The door's thickness appears only once the door leaves its frame, after the wheel has turned.
      edge.style.opacity = letGo && !abort ? '1' : doorAngle > 0.5 ? '1' : '0';
      if (!abort) {
        last = { g, tilt, shoulder, wheelAngle, doorAngle, onWheel: t >= T.toWheel && t < T.bolts };
      }
      layer.style.opacity = String(alpha);
      Object.keys(poses).forEach((name) => {
        poses[name].style.opacity = name === pose ? '1' : '0';
      });
      // Pressing a key: the hand leans in toward the fingertip.
      hand.style.transform =
        'translate(' + g.x + 'px,' + g.y + 'px) rotate(' + tilt + 'deg) scale(' + (1 - 0.06 * press) + ')';
      // The sleeve starts a little inside the photo's forearm, so a bent wrist never shows a gap.
      const w0 = WRIST_FROM_GRIP[pose];
      const len = Math.hypot(w0.x, w0.y);
      const w = { x: (w0.x * (len - ARM_TUCK)) / len, y: (w0.y * (len - ARM_TUCK)) / len };
      const s = 1 - 0.06 * press;
      const c = Math.cos(rad(tilt));
      const n = Math.sin(rad(tilt));
      const wrist = { x: g.x + s * (w.x * c - w.y * n), y: g.y + s * (w.x * n + w.y * c) };
      arm.style.height = Math.hypot(shoulder.x - wrist.x, shoulder.y - wrist.y) + 'px';
      arm.style.transform =
        'translate(' + (wrist.x - ARM_W / 2) + 'px,' + wrist.y + 'px) rotate(' + aim(wrist, shoulder) + 'deg)';

      if (abort ? abortK < 1 : t < T.leave) {
        raf = requestAnimationFrame(frame);
      } else {
        if (abort) {
          // back to a shut, locked door
          door.style.transform = '';
          door.style.transition = '';
        }
        finished = true;
        layer.style.opacity = '0';
        edge.style.opacity = '';
        setTurning(false);
        busyRef.current(false);
      }
    }
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      layer.style.opacity = '0';
      edge.style.opacity = '';
      keyEls.forEach((el) => el.classList.remove('key-down'));
      // Removed from the page mid-sequence (a filter changed): free the wall for the next locker.
      if (!finished) busyRef.current(false);
    };
  }, [turning]);

  // The keypad light goes back to standby once the door is shut again.
  useEffect(() => {
    if (!open && !turning && keypadRef.current) keypadRef.current.classList.remove('keypad-ok');
  }, [open, turning]);

  const cls =
    'locker' +
    (open ? ' locker-open' : '') +
    (turning || closing ? ' locker-turning' : '') +
    (closing ? ' locker-closing' : '') +
    (pulled ? ' locker-pulled' : '') +
    (busy ? ' locker-busy' : '') +
    (mine ? ' locker-mine' : '') +
    (blocked ? ' locker-blocked' : '') +
    (locked ? ' locker-locked' : '');

  return (
    <article className={cls} ref={lockerRef}>
      {/* Inside the locker */}
      <div className="locker-inside">
        <div className="inside-top">
          <span className="inside-number">No. {number}</span>
          <button type="button" className="inside-close" onClick={onToggle} disabled={closing} tabIndex={open ? 0 : -1}>
            <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
              <rect x="2.5" y="1.5" width="11" height="13" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <path d="M6 8h5M8.5 5.5 11 8l-2.5 2.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            Close door
          </button>
        </div>
        <button
          type="button"
          className={'inside-device' + (busy ? ' inside-device-empty' : '')}
          onClick={() => onOpenDetails()}
          tabIndex={open ? 0 : -1}
          aria-label={(device.holder_id ? 'See who has ' : 'Open details for ') + device.name}
        >
          <DeviceArt name={device.name} id={device.id} photo={device.photo} ghost={busy} />
        </button>
        <p className="inside-caption">
          {device.holder_id ? (
            <>
              Empty, with <b>{holder}</b>
            </>
          ) : busy ? (
            'Blocked by an admin'
          ) : (
            'Click the device for details'
          )}
        </p>
        <span className="inside-shelf" aria-hidden="true" />
      </div>

      {/* The door */}
      <div className="door" ref={doorRef}>
        <div className="door-face door-front">
          <div className="nameplate">
            <span className="nameplate-no">No. {number}</span>
            <h3 className="nameplate-name">{device.name}</h3>
            <div className="nameplate-tags">
              <span className="chip">{platformOf(device.name)}</span>
              {keySpecs.map(([label, value]) => (
                <span className="chip" key={label}>
                  {value}
                </span>
              ))}
              {mine && <span className="chip chip-yours">Yours</span>}
              {device.waiting > 0 && (
                <button
                  type="button"
                  className="chip chip-waiting chip-link"
                  onClick={() => onOpenDetails('waiting')}
                  title="See who is waiting"
                >
                  {device.waiting} waiting
                </button>
              )}
            </div>
          </div>

          <div className="door-band">
            <span className="bar-handle" ref={barRef} aria-hidden="true" />
            <button
              type="button"
              className="handle"
              onClick={pull}
              aria-expanded={open}
              aria-busy={turning}
              aria-label={'Pull the handle to open the locker for ' + device.name}
              tabIndex={open ? -1 : 0}
            >
              <span className="handle-label">Pull</span>
              <span className="wheel-box" ref={wheelBoxRef}>
                <span className="wheel">
                  <span className="wheel-spin" ref={spinRef}>
                    <Wheel />
                  </span>
                </span>
              </span>
            </button>
          </div>

          <div className="door-status">
            <span className={'led ' + (busy ? 'led-busy' : 'led-free')} aria-hidden="true" />
            <span title={doorText}>{doorText}</span>
          </div>
          <div className="keypad" ref={keypadRef} aria-hidden="true">
            <span className="keypad-screen">
              <span className="keypad-led" />
            </span>
            <span className="keypad-keys">
              {KEYS.map((k) => (
                <span key={k} className="key" data-key={k === '#' ? 'hash' : k}>
                  {k}
                </span>
              ))}
            </span>
          </div>
        </div>
        <div className="door-face door-back" aria-hidden="true" />
        <span className="door-edge" ref={edgeRef} aria-hidden="true" />
      </div>

      {/* Blocked: a veil over the whole locker for everyone but the owner, and a band that stays
          on the bottom edge whether the door is shut or open. Clicks pass through to the handle. */}
      {locked && <span className="blocked-veil" aria-hidden="true" />}
      {blocked && (
        <span className="blocked-band" role="status">
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden="true">
            <rect x="3" y="7" width="10" height="7" rx="1.5" fill="currentColor" />
            <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" fill="none" stroke="currentColor" strokeWidth="1.6" />
          </svg>
          {mine ? 'Blocked · held for you' : 'Blocked'}
        </span>
      )}

      {/* The person's hand and forearm, over the door, moved frame by frame */}
      <div className="hand-layer" ref={layerRef} aria-hidden="true">
        <span className="arm" ref={armRef} />
        <span className="hand" ref={handRef}>
          <span className="hand-pose" ref={openHandRef}>
            <HandPhoto pose="open" />
          </span>
          <span className="hand-pose" ref={pointRef}>
            <HandPhoto pose="point" />
          </span>
          <span className="hand-pose" ref={fistRef}>
            <HandPhoto pose="fist" />
          </span>
        </span>
      </div>
    </article>
  );
}
