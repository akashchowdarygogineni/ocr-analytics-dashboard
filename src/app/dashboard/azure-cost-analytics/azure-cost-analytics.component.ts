import { Component, OnInit, OnDestroy, ViewChild, ElementRef, ChangeDetectorRef, Input, OnChanges, SimpleChanges } from '@angular/core';
import { FormBuilder, FormGroup } from '@angular/forms';
import { Subject, takeUntil, Subscription, forkJoin, of } from 'rxjs';
import { debounceTime, catchError, switchMap, map } from 'rxjs/operators';
import { AzureCostService } from '../../services/azure-cost.service';
import { ApiService } from '../../services/api.service';
import { AzureCostRequest, AzureCostResponse, AzureCostRow } from '../../models/azure-cost.model';
import { Chart, ChartConfiguration } from 'chart.js/auto';
import { DashboardFilterSyncService } from '../../services/dashboard-filter-sync.service';

@Component({
  selector: 'app-azure-cost-analytics',
  templateUrl: './azure-cost-analytics.component.html',
  styleUrls: ['./azure-cost-analytics.component.css']
})
export class AzureCostAnalyticsComponent implements OnInit, OnChanges, OnDestroy {
  @Input() recentJobsData: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;
  @Input() ocrHtmlResponse: string | null = null;

  filterForm!: FormGroup;
  private destroy$ = new Subject<void>();

  isLoading = false;
  hasError = false;
  errorMessage = '';

  private isInitialLoad = true;
  private apiSubscription?: Subscription;

  lastSuccessfulAzureData?: AzureCostResponse;

  // Data to display
  totalCost: number = 0;
  currency: string = 'USD';
  serviceCostRows: AzureCostRow[] = [];
  breakdownRows: AzureCostRow[] = [];
  isDailyMode = false;
  drillDownMode = false;
  selectedDateKey = '';
  selectedDateLabel = '';
  selectedDateBreakdown: Array<{ service: string; cost: number }> = [];
  selectedDateTotal = 0;

  // Current visible views
  showTotalCostCard = false;
  showDonutChart = false;
  showAreaChart = false;
  showBreakdownTable = false;

  @ViewChild('donutChartCanvas') donutChartCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('areaChartCanvas') areaChartCanvas!: ElementRef<HTMLCanvasElement>;

  private donutChartInstance?: Chart<'doughnut'>;
  private trendChartInstance?: Chart<'line'>;
  private latestDailyRows: AzureCostRow[] = [];
  private latestPagesDataset = new Map<string, number>();

  // Table columns
  displayedColumns: string[] = ['ServiceName', 'ResourceType', 'Cost'];

  private activeExternalFilters: any = {};
  private activeDays: number | null = null;
  private activeStartDt: string | null = null;
  private activeEndDt: string | null = null;

  constructor(
    private fb: FormBuilder,
    private costService: AzureCostService,
    private cdr: ChangeDetectorRef,
    private filterSyncService: DashboardFilterSyncService,
    private apiService: ApiService
  ) { }

  ngOnInit(): void {
    this.initForm();

    // Listen for timeframe changes to reset groupBy if needed
    this.filterForm.get('timeframe')?.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(timeframe => {
      if (timeframe !== 'Custom' && this.filterForm.get('groupBy')?.value === 'ResourceType') {
        this.filterForm.patchValue({ groupBy: 'ServiceName' }, { emitEvent: false });
      } else if (timeframe === 'Custom' && this.filterForm.get('groupBy')?.value !== 'ResourceType') {
        this.filterForm.patchValue({ groupBy: 'ResourceType' }, { emitEvent: false });
      }
    });

    let previousFrom = this.filterForm.value.from;
    let previousTo = this.filterForm.value.to;

    // Listen for filter changes and reload data automatically with debounce
    this.filterForm.valueChanges.pipe(
      debounceTime(300),
      takeUntil(this.destroy$)
    ).subscribe((filters) => {
      const datesChanged = filters.from !== previousFrom || filters.to !== previousTo;
      previousFrom = filters.from;
      previousTo = filters.to;

      if (datesChanged && filters.from && filters.to) {
        console.log('Azure Date Filter Changed -> Triggering OCR API first via Top Dashboard Sync');
        const startDt = `${filters.from}T00:00`;
        const endDt = `${filters.to}T23:59`;
        this.filterSyncService.updateTopFilters({
          days: null,
          startDt: startDt,
          endDt: endDt
        });
      } else {
        // Non-date filter changed (e.g. Group By). Execute Azure Cost directly.
        this.loadData('internal');
      }
    });

    // Subscribe to external filter changes
    this.filterSyncService.sync$.pipe(takeUntil(this.destroy$)).subscribe(filters => {
      if (filters) {
        const { days, startDt, endDt, reset, ...otherFilters } = filters as any;
        
        if (reset) {
          console.log('Reset triggered from external source. Emulating initial load.');
          
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const pad = (n: number) => n.toString().padStart(2, '0');
          const yesterdayStr = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

          this.filterForm.patchValue({
            timeframe: 'Custom',
            granularity: 'None',
            groupBy: 'ResourceType',
            from: yesterdayStr,
            to: yesterdayStr
          }, { emitEvent: false });

          this.isInitialLoad = true;
          this.loadData('external');
          return;
        }

        this.activeExternalFilters = otherFilters;
        this.activeDays = days;
        this.activeStartDt = startDt;
        this.activeEndDt = endDt;
        console.log('Received external filters from service:', filters);

        const currentFilters = this.filterForm.value;

        if (startDt && endDt) {
          const fromStr = startDt.split('T')[0];
          const toStr = endDt.split('T')[0];
          
          if (currentFilters.timeframe !== 'Custom' || currentFilters.from !== fromStr || currentFilters.to !== toStr) {
            this.filterForm.patchValue({ timeframe: 'Custom', from: fromStr, to: toStr }, { emitEvent: false });
          }
        } else if (days !== null) {
          const toDate = new Date();
          toDate.setDate(toDate.getDate() - 1); // Always use yesterday as the end date
          
          const fromDate = new Date(toDate);
          fromDate.setDate(toDate.getDate() - (days - 1));

          const pad = (n: number) => n.toString().padStart(2, '0');
          const fromStr = `${fromDate.getFullYear()}-${pad(fromDate.getMonth() + 1)}-${pad(fromDate.getDate())}`;
          const toStr = `${toDate.getFullYear()}-${pad(toDate.getMonth() + 1)}-${pad(toDate.getDate())}`;

          if (currentFilters.timeframe !== 'Custom' || currentFilters.from !== fromStr || currentFilters.to !== toStr) {
            this.filterForm.patchValue({ timeframe: 'Custom', from: fromStr, to: toStr }, { emitEvent: false });
          }
        }
        
        this.loadData('external');
      }
    });

    // Default load (MonthToDate, None, ServiceName)
    this.loadData();
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['ocrHtmlResponse'] && this.ocrHtmlResponse) {
      this.latestPagesDataset = this.extractPagesFromOcrHtml(this.ocrHtmlResponse);
      if (this.isDailyMode && this.latestDailyRows.length > 0) {
        this.processAreaData(this.latestDailyRows);
      }
    }
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
    if (this.apiSubscription) {
      this.apiSubscription.unsubscribe();
    }
    if (this.donutChartInstance) {
      this.donutChartInstance.destroy();
    }
    if (this.trendChartInstance) {
      this.trendChartInstance.destroy();
    }
  }

  private initForm(): void {
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(today.getDate() - 1);

    const pad = (n: number) => n.toString().padStart(2, '0');
    const todayStr = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
    const yesterdayStr = `${yesterday.getFullYear()}-${pad(yesterday.getMonth() + 1)}-${pad(yesterday.getDate())}`;

    this.filterForm = this.fb.group({
      timeframe: ['Custom'],
      granularity: ['None'],
      groupBy: ['ResourceType'],
      from: [yesterdayStr],
      to: [yesterdayStr]
    });
  }

  // A getter to know if we should show custom date inputs
  get isCustomTimeframe(): boolean {
    return this.filterForm.get('timeframe')?.value === 'Custom';
  }

  get isCustomDailyTimeframe(): boolean {
    return this.filterForm.get('timeframe')?.value === 'CustomDaily';
  }

  get isDailyGranularity(): boolean {
    return this.filterForm.get('granularity')?.value === 'Daily';
  }

  loadData(source: 'internal' | 'external' = 'internal'): void {
    const filters = this.filterForm.value;
    console.log('[AzureCostAnalytics Component] loadData triggered', { filters, source });

    if (this.apiSubscription) {
      this.apiSubscription.unsubscribe();
    }

    this.isLoading = true;
    this.hasError = false;
    this.errorMessage = '';

    // Handle initial load
    if (this.isInitialLoad) {
      this.isInitialLoad = false;

      const azurePayload: AzureCostRequest = {
        grouping: filters.groupBy === 'ResourceType' ? ['ServiceName', 'ResourceType'] : ['ServiceName'],
        timeframe: filters.timeframe
      };
      if (filters.timeframe === 'Custom') {
        azurePayload.from = filters.from;
        azurePayload.to = filters.to;
      }
      if (filters.granularity === 'None') {
        azurePayload.type = 'ActualCost';
      }

      const initialExtraParams: any = {};
      if (filters.from && filters.to) {
        initialExtraParams.start_dt = filters.from.substring(0, 10);
        initialExtraParams.end_dt = filters.to.substring(0, 10);
      }

      const apiCall$ = this.costService.getCostData(azurePayload, initialExtraParams);

      this.apiSubscription = apiCall$.pipe(
        map(azureResponse => ({ azure: azureResponse, ocr: this.ocrHtmlResponse }))
      ).subscribe(this.handleDataResponse.bind(this));

      return;
    }
    // Determine if Azure Cost API needs to be called
    let requiresAzureCost = true;
    if (source === 'external') {
      requiresAzureCost = (this.activeDays !== null && this.activeDays !== undefined) || (!!this.activeStartDt && !!this.activeEndDt);
    }

    if (!requiresAzureCost) {
      console.log('Skipping Azure Cost API execution completely.');
      this.handleDataResponse({ azure: null, ocr: this.ocrHtmlResponse });
      return;
    }

    let apiCall$;

    if (filters.timeframe === 'MonthToDate' && filters.granularity === 'Daily') {
      if (!filters.from || !filters.to) {
        this.handleDataResponse({ azure: [], ocr: this.ocrHtmlResponse });
        return;
      }
      console.log('Azure Cost API Request (DailyTrend):', { from: filters.from, to: filters.to });
      apiCall$ = this.costService.getDailyCostTrend(filters.from, filters.to);
    } else {
      const azurePayload: AzureCostRequest = {
        grouping: filters.groupBy === 'ResourceType' ? ['ServiceName', 'ResourceType'] : ['ServiceName']
      };

      if (filters.timeframe === 'Custom') {
        if (!filters.from || !filters.to) {
          this.handleDataResponse({ azure: [], ocr: this.ocrHtmlResponse });
          return;
        }
        azurePayload.timeframe = 'Custom';
        azurePayload.from = filters.from;
        azurePayload.to = filters.to;
      } else {
        azurePayload.granularity = filters.granularity;
        if (filters.granularity === 'Daily' && filters.from && filters.to) {
          azurePayload.from = filters.from;
          azurePayload.to = filters.to;
          azurePayload.type = 'ActualCost';
        } else {
          azurePayload.timeframe = filters.timeframe;
          if (filters.granularity === 'None') {
            azurePayload.type = 'ActualCost';
          }
        }
      }

      const extraParams: any = {};
      if (this.activeStartDt && this.activeEndDt) {
        extraParams.start_dt = this.activeStartDt.substring(0, 10);
        extraParams.end_dt = this.activeEndDt.substring(0, 10);
      } else if (filters.from && filters.to && (filters.timeframe === 'Custom' || filters.granularity === 'Daily')) {
        extraParams.start_dt = filters.from.substring(0, 10);
        extraParams.end_dt = filters.to.substring(0, 10);
      }

      console.log('Azure Cost API Request:', { ...azurePayload, ...extraParams });
      apiCall$ = this.costService.getCostData(azurePayload, extraParams);
    }

    this.apiSubscription = apiCall$.pipe(
      map(azureResponse => ({ azure: azureResponse, ocr: this.ocrHtmlResponse }))
    ).subscribe(this.handleDataResponse.bind(this));
  }

  private handleDataResponse(results: any): void {
    const response = results.azure;
    const ocrResponse = results.ocr;

    this.isLoading = false;

    if (ocrResponse) {
      console.log('OCR API Response:', ocrResponse.substring(0, 200) + '...');
      this.latestPagesDataset = this.extractPagesFromOcrHtml(ocrResponse);
      console.log('Pages Processed Per Day:', Array.from(this.latestPagesDataset.entries()));
    } else {
      console.log('OCR API Response:', null);
      this.latestPagesDataset.clear();
    }

    if (response === null) {
      // Azure Cost API was skipped. Only refresh OCR overlay using existing Azure Cost data.
      if (this.isDailyMode && this.latestDailyRows.length > 0) {
        this.processAreaData(this.latestDailyRows);
      }
      return;
    }

    if (Array.isArray(response)) {
      this.hasError = true;
      this.errorMessage = 'Azure Cost API Error: Unable to load Azure Cost Analytics data at this time.';
      return;
    }

    this.lastSuccessfulAzureData = response;
    this.serviceCostRows = response.rows || [];

    // Dynamically determine Daily Mode based on returned data
    const hasDailyData = this.serviceCostRows.some((row: any) => !!row.UsageDate);
    this.isDailyMode = hasDailyData;

    // Update flags
    this.showTotalCostCard = response.total !== undefined;
    this.showDonutChart = this.serviceCostRows.length > 0 && !this.isDailyMode;
    this.showAreaChart = this.isDailyMode;
    this.showBreakdownTable = false;

    if (response.total !== undefined) {
      this.totalCost = response.total;
    }
    if (response.currency) {
      this.currency = response.currency;
    }

    if (this.isDailyMode) {
      this.resetDailySelection();
      this.processAreaData(this.serviceCostRows);
      this.destroyDonutChart();
    } else {
      this.resetDailySelection();
      this.destroyTrendChart();
      if (this.showDonutChart) {
        this.renderServiceDonutChart(response);
      } else {
        this.destroyDonutChart();
      }
    }
    this.breakdownRows = [];
  }

  private renderServiceDonutChart(response: AzureCostResponse): void {
    const rows = response.rows || [];
    const labels = rows.map(item => item.ServiceName || 'Unknown');
    const values = rows.map(item => Number(item.Cost) || 0);

    if (!labels?.length || !values?.length || values.some(v => typeof v !== 'number' || Number.isNaN(v))) {
      return;
    }

    this.cdr.detectChanges();

    if (this.donutChartInstance) {
      this.donutChartInstance.destroy();
      this.donutChartInstance = undefined;
    }

    setTimeout(() => {
      const canvas = this.donutChartCanvas?.nativeElement || document.getElementById('serviceNameChart') as HTMLCanvasElement | null;
      console.log('Canvas:', canvas);

      if (!canvas) {
        return;
      }

      const config: ChartConfiguration<'doughnut'> = {
        type: 'doughnut',
        data: {
          labels,
          datasets: [{
            data: values,
            backgroundColor: ['#FFB900', '#D83B01', '#0078D7', '#107C10', '#E3008C', '#00B294', '#00188F'],
            borderWidth: 0,
          }]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'right' }
          }
        }
      };

      this.donutChartInstance = new Chart(canvas, config);
    }, 0);
  }

  private processAreaData(rows: AzureCostRow[]): void {
    console.log('API Rows:', rows);

    this.latestDailyRows = rows;

    const rowsWithDate = rows.filter(r => !!r.UsageDate);
    const totalsByDate = new Map<string, number>();

    rowsWithDate.forEach(row => {
      const dateKey = this.toDateKey(row.UsageDate);
      totalsByDate.set(dateKey, (totalsByDate.get(dateKey) || 0) + (Number(row.Cost) || 0));
    });

    const dateKeys = Array.from(totalsByDate.keys()).sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    const chartData = dateKeys.map(dateKey => ({
      dateKey,
      date: this.toAxisDateLabel(dateKey),
      cost: totalsByDate.get(dateKey) || 0
    }));

    const visibleChartData = this.drillDownMode && this.selectedDateKey
      ? chartData.filter(item => item.dateKey === this.selectedDateKey)
      : chartData;

    const labels = visibleChartData.map(item => item.date);
    const values = visibleChartData.map(item => item.cost);

    console.log('Cost Dataset:', values);

    // Aggregate Pages Processed from latestPagesDataset
    const pagesValues = visibleChartData.map(item => this.latestPagesDataset.get(item.dateKey) || 0);

    console.log('Final Chart Labels:', labels);
    console.log('Final Chart Data:', pagesValues);

    if (!dateKeys.length) {
      this.resetDailySelection();
      this.destroyTrendChart();
      return;
    }

    if (!labels?.length || !values?.length || values.some(v => typeof v !== 'number' || Number.isNaN(v))) {
      return;
    }

    if (this.selectedDateKey && !dateKeys.includes(this.selectedDateKey)) {
      this.resetDailySelection();
    }

    console.log('Fixed Threshold Line:', 0.73);
    console.log('Threshold Line Rendered');

    const selectedIndex = visibleChartData.findIndex(item => item.dateKey === this.selectedDateKey);
    const pointRadius = values.map((_, index) => index === selectedIndex ? 6 : 3);
    const pointBackgroundColor = values.map((_, index) => index === selectedIndex ? '#107C10' : '#2FA74E');
    const pointBorderColor = values.map((_, index) => index === selectedIndex ? '#ffffff' : '#2FA74E');
    const pointBorderWidth = values.map((_, index) => index === selectedIndex ? 3 : 1);

    // Wait a tick for view to update and ViewChild to resolve if needed
    setTimeout(() => {
      this.destroyTrendChart();

      if (this.areaChartCanvas && this.areaChartCanvas.nativeElement) {
        const config: ChartConfiguration<'line'> = {
          type: 'line',
          data: {
            labels,
            datasets: [
              {
                label: 'Daily Cost',
                data: values,
                fill: true,
                backgroundColor: 'rgba(47, 167, 78, 0.22)',
                borderColor: '#2FA74E',
                borderWidth: 2,
                pointRadius,
                pointHoverRadius: 7,
                pointBackgroundColor,
                pointBorderColor,
                pointBorderWidth,
                yAxisID: 'y'
              },
              {
                label: 'Total Pages Processed',
                data: pagesValues,
                fill: false,
                borderColor: '#0078d4',
                backgroundColor: '#0078d4',
                borderWidth: 2,
                pointRadius: values.map((_, index) => index === selectedIndex ? 6 : 3),
                pointHoverRadius: 7,
                pointBackgroundColor: '#0078d4',
                pointBorderColor: '#ffffff',
                pointBorderWidth: 1,
                yAxisID: 'yRight'
              }
            ]
          },
          options: {
            responsive: true,
            maintainAspectRatio: false,
            elements: {
              line: { tension: 0.4 },
              point: { radius: 3 }
            },
            onClick: (_event, elements) => {
              if (!elements.length) {
                return;
              }
              const index = elements[0].index;
              const dateKey = visibleChartData[index]?.dateKey;
              if (!dateKey) {
                return;
              }
              this.drillDownMode = true;
              this.updateDailyBreakdown(dateKey, rowsWithDate);
              this.processAreaData(rows);
            },
            plugins: {
              legend: {
                display: true,
                position: 'top',
                labels: { color: '#605e5c' }
              },
              tooltip: {
                mode: 'index',
                intersect: false,
                callbacks: {
                  title: (context) => `Date: ${context[0].label}`,
                  label: (context) => {
                    const datasetLabel = context.dataset.label;
                    const val = context.raw as number;
                    if (datasetLabel === 'Daily Cost') {
                      return `Daily Cost: $${val.toFixed(2)}`;
                    } else if (datasetLabel === 'Total Pages Processed') {
                      return `Total Pages Processed: ${val}`;
                    }
                    return `${datasetLabel}: ${val}`;
                  }
                }
              }
            },
            scales: {
              x: { grid: { display: false } },
              y: {
                beginAtZero: true,
                position: 'left',
                suggestedMax: 0.8,
                title: {
                  display: true,
                  text: `Cost (${this.currency})`
                }
              },
              yRight: {
                beginAtZero: true,
                position: 'right',
                grid: { display: false },
                title: {
                  display: true,
                  text: 'Total Pages Processed'
                }
              }
            }
          },
          plugins: [{
            id: 'customThresholdPlugin',
            afterDraw: (chart: any) => {
              const ctx = chart.ctx;
              const yAxis = chart.scales['y'];
              if (!yAxis) return;
              
              const yVal = yAxis.getPixelForValue(0.73);
              const { left, right } = chart.chartArea;
              
              ctx.save();
              ctx.beginPath();
              ctx.strokeStyle = '#800080';
              ctx.lineWidth = 2;
              ctx.moveTo(left, yVal);
              ctx.lineTo(right, yVal);
              ctx.stroke();
              
              ctx.fillStyle = '#800080';
              ctx.font = 'bold 12px sans-serif';
              ctx.textBaseline = 'bottom';
              ctx.fillText('Fixed Build Cost ($0.73)', left + 5, yVal - 4);
              ctx.restore();
            }
          } as any]
        };
        this.trendChartInstance = new Chart(this.areaChartCanvas.nativeElement, config);
      }
    }, 0);
  }

  private updateDailyBreakdown(dateKey: string, rows: AzureCostRow[]): void {
    const selectedRows = rows.filter(row => this.toDateKey(row.UsageDate) === dateKey);
    const totalsByService = new Map<string, number>();

    selectedRows.forEach(row => {
      const key = row.ServiceName || 'Unknown';
      totalsByService.set(key, (totalsByService.get(key) || 0) + (Number(row.Cost) || 0));
    });

    this.selectedDateBreakdown = Array.from(totalsByService.entries())
      .map(([service, cost]) => ({ service, cost }))
      .sort((a, b) => b.cost - a.cost);

    this.selectedDateTotal = this.selectedDateBreakdown.reduce((sum, item) => sum + item.cost, 0);
    this.selectedDateKey = dateKey;
    this.selectedDateLabel = this.toDisplayDate(dateKey);
  }

  private resetDailySelection(): void {
    this.drillDownMode = false;
    this.selectedDateKey = '';
    this.selectedDateLabel = '';
    this.selectedDateBreakdown = [];
    this.selectedDateTotal = 0;
  }

  get selectedDateBadge(): string {
    return this.selectedDateLabel ? `Selected Date: ${this.selectedDateLabel}` : 'Selected Date: All Dates';
  }

  showAllDates(): void {
    this.resetDailySelection();
    if (this.isDailyMode && this.latestDailyRows.length > 0) {
      this.processAreaData(this.latestDailyRows);
    }
  }

  private destroyDonutChart(): void {
    if (this.donutChartInstance) {
      this.donutChartInstance.destroy();
      this.donutChartInstance = undefined;
    }
  }

  private destroyTrendChart(): void {
    if (this.trendChartInstance) {
      this.trendChartInstance.destroy();
      this.trendChartInstance = undefined;
    }
  }

  private toDateKey(dateValue: string | number | undefined): string {
    if (!dateValue) {
      return '';
    }

    const raw = String(dateValue).trim();

    // Handles API dates returned as YYYYMMDD numbers (e.g. 20260601)
    if (/^\d{8}$/.test(raw)) {
      return `${raw.slice(0, 4)}-${raw.slice(4, 6)}-${raw.slice(6, 8)}`;
    }

    if (raw.includes('T')) {
      return raw.split('T')[0];
    }

    const parsedDate = new Date(raw);
    if (Number.isNaN(parsedDate.getTime())) {
      return raw;
    }
    const month = `${parsedDate.getMonth() + 1}`.padStart(2, '0');
    const day = `${parsedDate.getDate()}`.padStart(2, '0');
    return `${parsedDate.getFullYear()}-${month}-${day}`;
  }

  private toAxisDateLabel(dateValue: string): string {
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) {
      return dateValue;
    }
    const day = `${parsedDate.getDate()}`.padStart(2, '0');
    const month = parsedDate.toLocaleDateString(undefined, { month: 'short' });
    return `${day} ${month}`;
  }

  private toDisplayDate(dateValue: string): string {
    const parsedDate = new Date(dateValue);
    if (Number.isNaN(parsedDate.getTime())) {
      return dateValue;
    }
    return parsedDate.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  formatResourceType(rawType: string): string {
    if (!rawType || rawType === '--' || rawType === 'Unknown') return rawType;

    const parts = rawType.split('/');
    const key = parts[parts.length - 1].toLowerCase();

    const friendlyNames: Record<string, string> = {
      'loadbalancers': 'Load Balancers',
      'publicipaddresses': 'Public IP Addresses',
      'virtualmachinescalesets': 'Virtual Machine Scale Sets',
      'virtualmachines': 'Virtual Machines',
      'galleries': 'Galleries',
      'disks': 'Disks',
      'storageaccounts': 'Storage Accounts',
      'networkinterfaces': 'Network Interfaces',
      'networksecuritygroups': 'Network Security Groups',
      'virtualnetworks': 'Virtual Networks',
      'workspaces': 'Workspaces',
      'components': 'Components',
      'serverfarms': 'App Service Plans',
      'sites': 'App Services',
      'vaults': 'Key Vaults',
      'actiongroups': 'Action Groups',
      'databases': 'Databases',
      'servers': 'Servers',
      'flexiblepostgresql': 'Flexible PostgreSQL',
      'namespaces': 'Namespaces'
    };

    if (friendlyNames[key]) {
      return friendlyNames[key];
    }

    return key.charAt(0).toUpperCase() + key.slice(1);
  }

  private extractPagesFromOcrHtml(htmlStr: string): Map<string, number> {
    const pagesByDate = new Map<string, number>();
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlStr, 'text/html');
      
      const tables = doc.querySelectorAll('table');
      for (let i = 0; i < tables.length; i++) {
        const table = tables[i];
        const headers = Array.from(table.querySelectorAll('th')).map(th => (th.textContent || '').trim().toLowerCase());
        
        let dateIdx = -1;
        let pagesIdx = -1;
        
        for (let j = 0; j < headers.length; j++) {
          const h = headers[j];
          if (h.includes('start time') || h.includes('timestamp') || h === 'date' || h === 'created') {
            dateIdx = j;
          }
          if (h === 'pages' || h === 'page count') {
            pagesIdx = j;
          }
        }
        
        if (dateIdx !== -1 && pagesIdx !== -1) {
          const rows = table.querySelectorAll('tbody tr');
          rows.forEach(row => {
            const cells = Array.from(row.querySelectorAll('td'));
            if (cells.length > Math.max(dateIdx, pagesIdx)) {
              const dateStr = (cells[dateIdx].textContent || '').trim();
              const pagesStr = (cells[pagesIdx].textContent || '').trim();
              
              const match = dateStr.match(/(\d{4}-\d{2}-\d{2})/);
              if (match) {
                const dateKey = match[1];
                const pages = parseInt(pagesStr.replace(/,/g, ''), 10) || 0;
                pagesByDate.set(dateKey, (pagesByDate.get(dateKey) || 0) + pages);
              }
            }
          });
          break;
        }
      }
    } catch (err) {
      console.error('Error parsing OCR HTML:', err);
    }
    return pagesByDate;
  }
}
