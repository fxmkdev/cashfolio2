import {
  AreaSeriesModule,
  BarSeriesModule,
  CartesianChartModule,
  StandaloneChartModule,
  CategoryAxisModule,
  CrossLinesModule,
  DonutSeriesModule,
  LegendModule,
  LocaleModule,
  LineSeriesModule,
  ModuleRegistry,
  NumberAxisModule,
  TimeAxisModule,
  PolarChartModule,
  UnitTimeAxisModule,
} from "ag-charts-community";
import {
  NavigatorModule,
  RangesModule,
  SankeySeriesModule,
  WaterfallSeriesModule,
  ZoomModule,
} from "ag-charts-enterprise";

let chartModulesRegistered = false;

const CHART_MODULES = [
  CartesianChartModule,
  StandaloneChartModule,
  LegendModule,
  LocaleModule,
  AreaSeriesModule,
  BarSeriesModule,
  LineSeriesModule,
  CategoryAxisModule,
  CrossLinesModule,
  TimeAxisModule,
  UnitTimeAxisModule,
  NumberAxisModule,
  PolarChartModule,
  DonutSeriesModule,
  SankeySeriesModule,
  WaterfallSeriesModule,
  NavigatorModule,
  RangesModule,
  ZoomModule,
];

export function ensureChartModulesRegistered() {
  if (chartModulesRegistered) {
    return;
  }

  ModuleRegistry.registerModules(CHART_MODULES);
  chartModulesRegistered = true;
}
