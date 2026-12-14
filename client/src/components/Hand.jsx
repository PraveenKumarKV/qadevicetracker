// The person's right hand: real photos, cut out from their background, in three poses.
// The photos live in client/public/hands. They were scaled so the wrist is the same width in all
// three, so the hand keeps its size as it changes pose.
//
// All sizes are in page pixels. `grip` is the point the hand works with: the index fingertip,
// the middle of the closed fist, or the base of the fingers for the open hand.
// `wrist` is where the forearm in the photo fades out and the drawn sleeve takes over.
export const HAND_POSES = {
  open: { src: '/hands/open.webp', w: 49.8, h: 73.1, grip: { x: 24.4, y: 29.1 }, wrist: { x: 25.8, y: 65 } },
  point: { src: '/hands/point.webp', w: 36.4, h: 68.5, grip: { x: 11, y: 2 }, wrist: { x: 14.7, y: 60.8 } },
  fist: { src: '/hands/fist.webp', w: 43.6, h: 62.8, grip: { x: 19.4, y: 8.8 }, wrist: { x: 19.9, y: 55.8 } },
};

// One pose, placed so its grip point sits on the hand element's origin.
export function HandPhoto({ pose }) {
  const p = HAND_POSES[pose];
  return (
    <img
      className="hand-photo"
      src={p.src}
      width={p.w}
      height={p.h}
      alt=""
      draggable="false"
      style={{ left: -p.grip.x, top: -p.grip.y }}
    />
  );
}
