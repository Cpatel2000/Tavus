interface SparklineProps {
  values: number[];
  width: number;
  height: number;
  max?: number;
  lineColor: string;
  accentColor: string;
  gridColor: string;
  surfaceColor: string;
  emptyLabel?: string;
}

export function Sparkline({
  values,
  width,
  height,
  max = 10,
  lineColor,
  accentColor,
  gridColor,
  surfaceColor,
  emptyLabel = 'Not enough turns yet',
}: SparklineProps) {
  if (values.length < 2) {
    return (
      <div style={{ height, display: 'flex', alignItems: 'center', color: lineColor, fontSize: 14 }}>
        {emptyLabel}
      </div>
    );
  }

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - (Math.max(0, Math.min(max, v)) / max) * height;
    return [x, y] as const;
  });
  const path = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lastX, lastY] = points[points.length - 1];

  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <line x1={0} y1={height} x2={width} y2={height} stroke={gridColor} strokeWidth={1} />
      <path d={path} fill="none" stroke={lineColor} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lastX} cy={lastY} r={5} fill={accentColor} stroke={surfaceColor} strokeWidth={2} />
    </svg>
  );
}
