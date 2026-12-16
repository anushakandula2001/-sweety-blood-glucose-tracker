/** The value of a point in a chart, with a fine line to it where several points share the space. */
export function PointLabel({ point: { x, y, label }, children }) {
  const above = label.y < y;
  return (
    <g>
      {label.linked && <line className="point-link" x1={label.x} y1={above ? label.y + 4 : label.y - 14} x2={x} y2={above ? y - 7 : y + 7} />}
      <text className="point-value" x={label.x} y={label.y} textAnchor="middle">
        {children}
      </text>
    </g>
  );
}
