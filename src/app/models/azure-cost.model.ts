export interface AzureCostRequest {
  timeframe?: 'MonthToDate' | 'Custom';
  type?: 'ActualCost';
  granularity?: 'None' | 'Daily';
  grouping: string[];
  from?: string;
  to?: string;
}

export interface AzureCostRow {
  Cost: number;
  ServiceName?: string;
  ResourceType?: string;
  UsageDate?: string | number;
}

export interface AzureCostResponse {
  resource_group?: string;
  total?: number;
  currency?: string;
  rows: AzureCostRow[];
}
