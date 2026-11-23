import { Circle, Polygon, Rect } from 'react-native-svg';

export type MarkerShape = 'circle' | 'square' | 'triangle' | 'diamond' | 'none';

/** Point marker; different shapes distinguish series without relying on colour (NFR-6). */
export function Marker({ shape, x, y, color, fill, size = 4 }: { shape: MarkerShape; x: number; y: number; color: string; fill: string; size?: number }) {
  const s = size;
  switch (shape) {
    case 'circle':
      return <Circle cx={x} cy={y} r={s} stroke={color} strokeWidth={2} fill={color} />;
    case 'square':
      return <Rect x={x - s} y={y - s} width={2 * s} height={2 * s} stroke={color} strokeWidth={2} fill={fill} />;
    case 'triangle':
      return <Polygon points={`${x},${y - s - 1} ${x - s - 1},${y + s} ${x + s + 1},${y + s}`} stroke={color} strokeWidth={2} fill={color} />;
    case 'diamond':
      return <Polygon points={`${x},${y - s - 1} ${x + s + 1},${y} ${x},${y + s + 1} ${x - s - 1},${y}`} stroke={color} strokeWidth={2} fill={fill} />;
    default:
      return null;
  }
}
