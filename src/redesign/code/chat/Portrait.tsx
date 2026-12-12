import { useState, type PointerEvent } from "react";

/** The cutout is 2x its largest display size (87 by 104 CSS pixels). */
export const PORTRAIT_SRC = "/redesign/chat/illona-cutout.webp";

/**
 * Her headshot, lifted from its background on-device, standing out of a
 * disc: the head breaks the rim and the bust tilts a little with a mouse
 * pointer. No tilt under reduced motion (chat.css). Decorative: the drawer's
 * title names it.
 */
export default function Portrait() {
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const r = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    setTilt({ x: py * -14, y: px * 18 });
  };
  return (
    <div
      className="c-chat-p3d"
      aria-hidden="true"
      onPointerMove={onMove}
      onPointerLeave={() => setTilt({ x: 0, y: 0 })}
    >
      <div
        className="c-chat-p3d-stage"
        style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y}deg)` }}
      >
        <span className="c-chat-p3d-disc" />
        <img
          className="c-chat-p3d-img"
          src={PORTRAIT_SRC}
          alt=""
          width={200}
          height={240}
          decoding="async"
        />
      </div>
    </div>
  );
}
