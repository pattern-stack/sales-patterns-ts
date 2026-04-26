export interface SparklineProps {
  data: number[];
  width?: number;       // default 140
  height?: number;      // default 28
  color?: string;       // default "hsl(var(--muted-foreground))"
  fill?: string;
  strokeWidth?: number; // default 1.2
  markLast?: boolean;
}

export function Sparkline({
  data,
  width = 140,
  height = 28,
  color = "hsl(var(--muted-foreground))",
  fill,
  strokeWidth = 1.2,
  markLast = false,
}: SparklineProps) {
  if (data.length < 2) {
    return <svg width={width} height={height} aria-hidden />;
  }

  const min = Math.min(...data);
  const max = Math.max(...data);
  const range = max - min || 1;

  const pad = strokeWidth;
  const innerW = width - pad * 2;
  const innerH = height - pad * 2;

  const points: [number, number][] = data.map((v, i) => {
    const x = pad + (i / (data.length - 1)) * innerW;
    const y = pad + innerH - ((v - min) / range) * innerH;
    return [x, y];
  });

  const polyline = points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`).join(" ");

  const firstPt = points[0] as [number, number];
  const lastPt = points[points.length - 1] as [number, number];

  let fillPath: string | undefined;
  if (fill) {
    const areaPoints = [
      `${firstPt[0].toFixed(2)},${(pad + innerH).toFixed(2)}`,
      ...points.map(([x, y]) => `${x.toFixed(2)},${y.toFixed(2)}`),
      `${lastPt[0].toFixed(2)},${(pad + innerH).toFixed(2)}`,
    ].join(" ");
    fillPath = areaPoints;
  }

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
      style={{ display: "block", overflow: "visible" }}
    >
      {fillPath && (
        <polygon points={fillPath} fill={fill} stroke="none" />
      )}
      <polyline
        points={polyline}
        fill="none"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {markLast && (
        <circle
          cx={lastPt[0]}
          cy={lastPt[1]}
          r={strokeWidth * 2}
          fill={color}
        />
      )}
    </svg>
  );
}
