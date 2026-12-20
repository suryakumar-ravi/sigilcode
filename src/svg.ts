// SVG path pieces for drawing a ring code's art. Paths, not elements,
// so many like shapes can be merged into one path and drawn in one go.

const f4 = (v: number) => (+v).toFixed(4);

/** A circle as two arcs. */
export const circlePath = (cx: number, cy: number, r: number): string =>
  `M${f4(cx - r)} ${f4(cy)}a${f4(r)} ${f4(r)} 0 1 0 ${f4(2 * r)} 0a${f4(r)} ${f4(r)} 0 1 0 ${f4(-2 * r)} 0z`;

/** An ellipse turned `deg` degrees about its centre, as two arcs. */
export const ellipsePath = (cx: number, cy: number, rx: number, ry: number, deg: number): string => {
  const t = (deg * Math.PI) / 180;
  const dx = rx * Math.cos(t);
  const dy = rx * Math.sin(t);
  return `M${f4(cx - dx)} ${f4(cy - dy)}A${f4(rx)} ${f4(ry)} ${deg} 1 0 ${f4(cx + dx)} ${f4(cy + dy)}A${f4(rx)} ${f4(ry)} ${deg} 1 0 ${f4(cx - dx)} ${f4(cy - dy)}z`;
};
