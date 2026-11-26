import { Chart, type ChartProps } from './Chart';

export type { ChartPoint, ChartSeries } from './Chart';
export const LineChart = (props: ChartProps) => <Chart kind="line" {...props} />;
