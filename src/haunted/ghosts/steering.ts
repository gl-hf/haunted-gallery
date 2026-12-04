/**
 * Flee steering for ghosts (requirement 4.5). Pure and allocation-free variants for frame loops.
 */
export interface Vec2 {
  x: number;
  y: number;
}

/**
 * Velocity of magnitude `speed` pointing from the cursor towards the ghost (i.e. away from the cursor).
 * When ghost and cursor coincide the ghost escapes straight up (negative screen y).
 */
export function fleeVelocity(ghost: Vec2, cursor: Vec2, speed: number, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  const dx = ghost.x - cursor.x;
  const dy = ghost.y - cursor.y;
  const d = Math.hypot(dx, dy);
  if (d > 1e-9 && Number.isFinite(d)) {
    out.x = (dx / d) * speed;
    out.y = (dy / d) * speed;
  } else {
    out.x = 0;
    out.y = -speed;
  }
  return out;
}

/**
 * One flee step: p' = p + dir·speed·dt + perp(dir)·wobble.
 * The radial part grows the distance and the perpendicular part cannot shrink it, so
 * |p' − cursor| > |p − cursor| whenever speed·dt > 0.
 */
export function fleeStep(p: Vec2, cursor: Vec2, speed: number, dt: number, wobble = 0, out: Vec2 = { x: 0, y: 0 }): Vec2 {
  fleeVelocity(p, cursor, 1, out);
  const ux = out.x;
  const uy = out.y;
  const s = speed * dt;
  out.x = p.x + ux * s - uy * wobble;
  out.y = p.y + uy * s + ux * wobble;
  return out;
}
