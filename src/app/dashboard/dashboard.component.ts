import { DOCUMENT } from '@angular/common';
import { Component, Inject, OnDestroy, OnInit, HostListener, ViewChild } from '@angular/core';
import { ActivatedRoute } from '@angular/router';

import { ApiService } from '../services/api.service';
import { environment } from '../../environments/environment';
import { DashboardFilterSyncService } from '../services/dashboard-filter-sync.service';

interface RecentJobColumnDef {
  key: string;
  label: string;
  aliases: string[];
  compactOnly?: boolean;
}

interface RecentJobViewRow {
  values: Record<string, string>;
}

interface RecentJobsCompactDraft {
  fileId: string;
  search: string;
}

interface RecentJobsExpandedFilters {
  jobId: string;
  fileId: string;
  pages: string;
  size: string;
  dpi: string;
  queueWait: string;
  totalTime: string;
  ocrConfidence: string;
  handledBy: string;
  retries: string;
  page: number;
  pageSize: number;
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.css']
})
export class DashboardComponent implements OnInit, OnDestroy {
  loading = true;
  errorMessage = '';
  htmlData = '';
  // Split parts for tabs
  private recentJobsSourceHtml = '';
  private instancesSourceHtml = '';
  headerHtml = '';
  recentJobsHtml = '';
  instancesHtml = '';
  stageTimingHtml = '';
  queueDepthHtml = '';

  // Extracted report title HTML (e.g. "OCR Pipeline Report")
  reportTitleHtml = '';
  reportSubtitle = 'Live operational monitoring for throughput, queue pressure, and stage performance.';

  // Angular-driven filter form state
  hoursValue: number | null = null;
  daysValue: number | null = null;
  startDtValue = '';
  endDtValue = '';
  fileId: string = '';
  jobsCount: number | null = null;
  instancesCount: number | null = null;
  orgDropdownOpen = false;
  orgSearch = '';
  selectedOrganizations: string[] = [];
  allOrganizations: string[] = [];
  instanceFilter = 'all';
  autoRefreshEnabled = true;

  activeExplicitFilter: 'days' | 'dates' | 'hours' | 'other' | null = null;

  onFilterInteract(type: string): void {
    this.activeExplicitFilter = type as any;
  }

  readonly hoursOptions: number[] = [1, 3, 6, 12, 24, 48];
  readonly daysOptions: number[] = [1, 2, 5, 7, 14, 30];
  readonly jobsOptions: number[] = [10, 25, 50, 100, 200];
  readonly instancesOptions: number[] = [1, 2, 5, 10, 20, 50];

  // Detailed table toolbar state
  tableSearch = '';
  tableStatus = 'all';
  tableStage = 'all';
  tableSort = 'newest';
  tablePage = 1;
  tablePageSize = 8;
  tableSummary = 'No table loaded yet';
  tableTotalRows = 0;
  tableTotalPages = 1;

  // Active section controlled by the left sidebar.
  activeSection: 'overview' | 'recent' | 'instances' | 'queue' | 'stage' = 'overview';

  // KPI placeholders for the redesigned cards
  jobsProcessed = 0;
  jobsTrend = 0;
  successRate = 0;
  successTrend = 0;
  p95ProcessingTime = 0;
  p95Trend = 0;
  p95QueueWait = 0;
  queueTrend = 0;
  activeInstances = 0;
  instanceCapacity = 0;
  instancesUtilization = 0;

  // Bottom horizontal analytics fragments (queue health and stage timing)
  queueHealthHtml = '';

  dashboardSummaryInfo = '';
  dashboardSummaryCards: Array<{ label: string; value: string }> = [];

  reportsSummary = {
    exports: 0,
    pdfReports: 0,
    csvDownloads: 0
  };

  settingsSummary = {
    autoRefresh: true,
    defaultRange: '24h'
  };

  // stage P95 map (seconds)
  stageP95Map: { [stage: string]: number } = {
    upload: 0.72,
    ocr: 8.91,
    detection: 6.21,
    tagging: 3.12,
    validation: 1.45,
    export: 0.62
  };

  // expose Math for template math operations
  math = Math;

  // Structured datasets parsed from server-provided HTML tables
  recentJobsData: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;
  instancesData: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;
  queueData: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;
  stageData: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;
  hasQueueData = false;
  showQueueEmptyState = true;
  queueChartData: {
    timestamps: string[];
    ready: (number | null)[];
    unacked: (number | null)[];
    pagesPerMin: (number | null)[];
  } | null = null;


  readonly recentCompactColumns: RecentJobColumnDef[] = [
    { key: 'jobId', label: 'JOB ID', aliases: ['job id', 'jobid', 'job'] },
    { key: 'fileId', label: 'FILE ID', aliases: ['file id', 'fileid', 'file'] },
    { key: 'pages', label: 'PAGES', aliases: ['pages', 'page count'] },
    { key: 'size', label: 'SIZE', aliases: ['size', 'file size'] },
    { key: 'dpi', label: 'DPI', aliases: ['dpi'] },
    { key: 'queueWait', label: 'QUEUE WAIT', aliases: ['queue wait', 'p95 queue wait', 'wait time'] },
    { key: 'totalTime', label: 'TOTAL TIME', aliases: ['total time', 'p95 proc time', 'processing time'] },
    { key: 'ocrConfidence', label: 'OCR CONF.', aliases: ['ocr conf.', 'ocr confidence', 'confidence'] },
    { key: 'handledBy', label: 'HANDLED BY', aliases: ['handled by', 'instance', 'role'] },
    { key: 'retries', label: 'RETRIES', aliases: ['retries'] },
    { key: 'server', label: 'SERVER', aliases: ['server', 'host'] },
    { key: 'fileLink', label: 'FILE LINK', aliases: ['file link', 'link', 'url'] },
    { key: 'user', label: 'USER', aliases: ['user', 'username'] },
    { key: 'organization', label: 'ORGANIZATION', aliases: ['organization', 'org'] }
  ];

  readonly recentExpandedColumns: RecentJobColumnDef[] = [
    { key: 'jobId', label: 'JOB ID', aliases: ['job id', 'jobid', 'job'] },
    { key: 'fileId', label: 'FILE ID', aliases: ['file id', 'fileid', 'file'] },
    { key: 'pages', label: 'PAGES', aliases: ['pages', 'page count'] },
    { key: 'size', label: 'SIZE', aliases: ['size', 'file size'] },
    { key: 'dpi', label: 'DPI', aliases: ['dpi'] },
    { key: 'queueWait', label: 'QUEUE WAIT', aliases: ['queue wait', 'p95 queue wait', 'wait time'] },
    { key: 'totalTime', label: 'TOTAL TIME', aliases: ['total time', 'p95 proc time', 'processing time'] },
    { key: 'ocrConfidence', label: 'OCR CONF.', aliases: ['ocr conf.', 'ocr confidence', 'confidence'] },
    { key: 'handledBy', label: 'HANDLED BY', aliases: ['handled by', 'instance', 'role'] },
    { key: 'retries', label: 'RETRIES', aliases: ['retries'] },
    { key: 'server', label: 'SERVER', aliases: ['server', 'host'] },
    { key: 'fileLink', label: 'FILE LINK', aliases: ['file link', 'link', 'url'] },
    { key: 'user', label: 'USER', aliases: ['user', 'username'] },
    { key: 'organization', label: 'ORGANIZATION', aliases: ['organization', 'org'] }
  ];

  recentCompactDraft: RecentJobsCompactDraft = {
    fileId: 'all',
    search: ''
  };

  private recentCompactApplied: RecentJobsCompactDraft = {
    fileId: 'all',
    search: ''
  };

  recentCompactRows: RecentJobViewRow[] = [];
  recentCompactTotalRows = 0;
  recentCompactTotalPages = 1;
  recentCompactPage = 1;
  recentCompactPageSize = 5;
  recentCompactSummary = 'Showing 0 to 0 of 0 rows';
  recentCompactFileIds: string[] = [];

  recentExpandedFilters: RecentJobsExpandedFilters = {
    jobId: '',
    fileId: '',
    pages: '',
    size: '',
    dpi: '',
    queueWait: '',
    totalTime: '',
    ocrConfidence: '',
    handledBy: '',
    retries: '',
    page: 1,
    pageSize: 5
  };

  recentExpandedRows: RecentJobViewRow[] = [];
  recentExpandedTotalRows = 0;
  recentExpandedTotalPages = 1;
  recentExpandedSummary = 'Showing 0 to 0 of 0 rows';

  // Per-widget filter state (independent)
  recentFilters = { search: '', status: 'all', instance: 'all', sort: 'newest', page: 1, pageSize: 8 };
  instancesFilters = { search: '', status: 'all', role: 'all', sort: 'newest', page: 1, pageSize: 8 };
  queueFilters = { stage: 'all', timeRangeHours: 24, queueStatus: 'all', sort: 'p95', page: 1, pageSize: 8 };

  // View All mode
  viewAllType: 'recent' | 'instances' | 'queue' | 'stages' | null = null;
  viewAllFilters: any = {};


  private readonly assetMarker = 'ocr-dashboard-html';
  private readonly themeMarker = 'ocr-dashboard-light-theme';
  private readonly originalBodyClassName: string;
  private readonly originalTitle: string;

  constructor(
    private apiService: ApiService,
    @Inject(DOCUMENT) private document: Document,
    private route: ActivatedRoute,
    private filterSyncService: DashboardFilterSyncService
  ) {
    this.originalBodyClassName = this.document.body.className;
    this.originalTitle = this.document.title;
  }

  ngOnInit(): void {
    // Page load requirement: Top Filters Days = 1
    this.daysValue = 1;

    // watch for sidebar-driven view changes via query param `view`
    this.route.queryParams.subscribe((params) => {
      const view = (params['view'] as string) || 'overview';
      this.activeSection = (['overview', 'recent', 'instances', 'queue', 'stage'].includes(view) ? (view as any) : 'overview');
      // reset paging when switching sections
      this.tablePage = 1;
      this.renderTableViews();
      // No automatic modal open here — the Recent Jobs full page renders in-place.
    });

    // Automatically sync Azure dates to Top Dashboard Filters
    this.filterSyncService.syncBack$.subscribe(filters => {
      if (filters && filters.startDt && filters.endDt) {
        const startDt = filters.startDt.split('T')[0];
        const endDt = filters.endDt.split('T')[0];

        if (this.startDtValue !== startDt || this.endDtValue !== endDt || this.daysValue !== null) {
          console.log('Top Filter Start Date:', startDt);
          console.log('Top Filter End Date:', endDt);

          this.startDtValue = startDt;
          this.endDtValue = endDt;
          this.daysValue = null;
          this.hoursValue = null;

          // Trigger existing sequential dashboard refresh
          this.applyFilters();
        }
      }
    });

    this.loadDashboard({ window: '1d' });
  }

  ngOnDestroy(): void {
    this.restoreDocumentState();
  }

  // Load dashboard. If `options` is provided, only include the provided query params.
  loadDashboard(options?: { window?: string; jobs?: number; instances?: number; file_id?: string | number; hours?: number; start_dt?: string; end_dt?: string; organization?: string }, azureFilters?: any): void {
    this.loading = true;
    this.errorMessage = '';

    // Temporary runtime verification logs for the dashboard data flow.
    // eslint-disable-next-line no-console
    console.log('Dashboard loadDashboard request options', options ?? { jobs: environment.jobs, instances: environment.instances });

    this.apiService.getOcrDashboard(options).subscribe({
      next: (response) => {
        // eslint-disable-next-line no-console
        console.log('Dashboard subscribe() received response', typeof response, response?.length ?? 0);
        // eslint-disable-next-line no-console
        console.log('Recent Jobs API Response', response);
        this.applyHtmlResponse(response);
        this.loading = false;
        this.htmlData = response;
        
        // Trigger Azure Cost API AFTER OCR response
        if (azureFilters) {
          this.filterSyncService.updateFilters(azureFilters);
        }
      },
      error: () => {
        this.errorMessage = 'Unable to load the OCR dashboard. Check the API URL, CORS policy, or backend availability.';
        this.loading = false;
        
        if (azureFilters) {
          this.filterSyncService.updateFilters(azureFilters);
        }
      }
    });
  }

  private applyHtmlResponse(response: string): void {
    console.log('OCR API Response:', response);
    const parser = new DOMParser();
    const parsedDocument = parser.parseFromString(response, 'text/html');

    this.removeInjectedAssets();
    this.removeThemeOverrides();
    this.removeStatusColumn(parsedDocument);
    this.removeEmptySummaryCards(parsedDocument, 3);
    this.removeInstanceColumns(parsedDocument, ['cost (est.)', 'kind']);
    this.removeBackendFilterControls(parsedDocument);
    this.syncDocumentMetadata(parsedDocument);
    this.injectHeadAssets(parsedDocument);
    this.injectThemeOverrides();

    // Extract tab sections from parsedDocument so we can render them via Angular state
    this.recentJobsHtml = this.extractAndRemoveSection(parsedDocument, ['recent jobs', 'recent job', 'jobs']);
    this.instancesHtml = this.extractAndRemoveSection(parsedDocument, ['instances', 'instance']);
    this.stageTimingHtml = this.extractAndRemoveSection(parsedDocument, ['stage timing breakdown', 'stage timing']);
    this.queueDepthHtml = this.extractAndRemoveSection(parsedDocument, ['queue depth', 'queue']);

    // Keep separate fragments for the redesigned horizontal analytics section
    this.queueHealthHtml = this.queueDepthHtml || '';

    // Keep source fragments so the table toolbar can re-render them on demand.
    this.recentJobsSourceHtml = this.recentJobsHtml ? this.addStartEndColumnsToRecentJobs(this.recentJobsHtml) : '';
    this.instancesSourceHtml = this.instancesHtml;

    // Parse structured datasets for per-widget filtering
    this.recentJobsData = this.parseTableToObjects(this.recentJobsSourceHtml || this.recentJobsHtml);

    // Extract unique organization names from the recent jobs rows (only if no organization filter is active)
    if (this.recentJobsData && this.recentJobsData.rows) {
      if (!this.selectedOrganizations.length) {
        const orgSet = new Set<string>();
        this.recentJobsData.rows.forEach((row) => {
          const org = row['organization'];
          if (org) {
            orgSet.add(org);
          }
        });
        this.allOrganizations = Array.from(orgSet).sort((a, b) =>
          a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' })
        );
      }
    }

    this.instancesData = this.parseTableToObjects(this.instancesSourceHtml || this.instancesHtml);
    this.stageData = this.parseTableToObjects(this.stageTimingHtml);
    // eslint-disable-next-line no-console
    console.log('Stage Data parsed for Stage Analytics:', this.stageData);
    this.queueData = this.parseTableToObjects(this.queueDepthHtml || this.queueHealthHtml);

    // Parse graph data
    let qpts: Array<{ ts: string; ready: number; unacked: number }> = [];
    let lpts: Array<{ ts: string; pages_per_min: number }> = [];
    try {
      const qptsMatch = response.match(/var\s+qpts\s*=\s*(\[[\s\S]*?\])\s*;/);
      if (qptsMatch) {
        qpts = JSON.parse(qptsMatch[1]);
      }
      const lptsMatch = response.match(/var\s+lpts\s*=\s*(\[[\s\S]*?\])\s*;/);
      if (lptsMatch) {
        lpts = JSON.parse(lptsMatch[1]);
      }
    } catch (e) {
      console.error('Failed to parse qpts/lpts from script', e);
    }

    const tsSet: { [key: string]: boolean } = {};
    qpts.forEach(p => { if (p.ts) tsSet[p.ts] = true; });
    lpts.forEach(p => { if (p.ts) tsSet[p.ts] = true; });
    const labels = Object.keys(tsSet).sort();

    const lookup = (arr: any[], ts: string, key: string): number | null => {
      for (let i = 0; i < arr.length; i++) {
        if (arr[i].ts === ts) {
          const val = arr[i][key];
          return val !== undefined && val !== null ? Number(val) : null;
        }
      }
      return null;
    };

    const readyData = labels.map(ts => lookup(qpts, ts, 'ready'));
    const unackedData = labels.map(ts => lookup(qpts, ts, 'unacked'));
    const pagesData = labels.map(ts => lookup(lpts, ts, 'pages_per_min'));

    const graphData = {
      timestamps: labels,
      ready: readyData,
      unacked: unackedData,
      pagesPerMin: pagesData
    };

    const hasGraphData = labels.length > 0 && (readyData.length > 0 || unackedData.length > 0 || pagesData.length > 0);

    const showEmptyState = !response || response.trim() === '' || !hasGraphData;

    this.hasQueueData = !showEmptyState;
    this.showQueueEmptyState = showEmptyState;

    if (!showEmptyState) {
      this.queueChartData = graphData;
    } else {
      this.queueChartData = null;
    }

    // eslint-disable-next-line no-console
    console.log('Queue Depth Raw Response', response);
    // eslint-disable-next-line no-console
    console.log('Parsed Graph Data', graphData);
    // eslint-disable-next-line no-console
    console.log('Show Empty State', showEmptyState);


    this.syncRecentJobsViews();

    // Render the visible table views using the active toolbar state.
    this.renderTableViews();

    // Remaining body becomes header/top area (header + summary cards)
    // Remove empty siblings immediately before any 'queue' related element (targeted removal of blank cards)
    this.removeEmptySiblingsBeforeTarget(parsedDocument, ['queue', 'queue depth', 'queue-depth'], 3);

    this.headerHtml = parsedDocument.body?.innerHTML?.trim() || '';
    this.syncDynamicStateFromDocument(parsedDocument);

    // Extract the main report title (e.g., "OCR Pipeline Report") and remove it from headerHtml
    try {
      const titleHeading = Array.from(parsedDocument.querySelectorAll('h1,h2,h3')).find(h => /ocr pipeline/i.test((h.textContent || '').trim()));
      if (titleHeading) {
        this.reportTitleHtml = titleHeading.outerHTML;
        // remove heading from headerHtml to avoid duplication
        titleHeading.remove();
        this.headerHtml = parsedDocument.body?.innerHTML?.trim() || '';
      }
    } catch (err) {
      // ignore parsing errors
    }

    // Keep fallback htmlData for compatibility
    this.htmlData =
      this.headerHtml + this.recentJobsHtml + this.instancesHtml + this.stageTimingHtml + this.queueDepthHtml || response;
  }

  private syncDynamicStateFromDocument(parsedDocument: Document): void {
    const recentMetrics = this.extractTableMetrics(this.recentJobsSourceHtml || this.recentJobsHtml);
    const instanceMetrics = this.extractInstanceMetrics(this.instancesSourceHtml || this.instancesHtml);
    const stageMetrics = this.extractStageMetrics(this.stageTimingHtml);

    this.jobsProcessed = recentMetrics.totalRows;
    this.successRate = recentMetrics.totalRows ? Number(((recentMetrics.successRows / recentMetrics.totalRows) * 100).toFixed(2)) : 0;
    this.successTrend = recentMetrics.successRows;
    this.jobsTrend = recentMetrics.totalRows ? Number(((recentMetrics.successRows / Math.max(recentMetrics.totalRows, 1)) * 10).toFixed(1)) : 0;
    this.p95ProcessingTime = stageMetrics.ocrP95;
    this.activeInstances = instanceMetrics.activeInstances;
    this.instanceCapacity = instanceMetrics.instanceCapacity;
    this.instancesUtilization = this.instanceCapacity ? Math.round((this.activeInstances / this.instanceCapacity) * 100) : 0;
    this.p95Trend = stageMetrics.stageSpread;

    const reportStats = this.extractReportStats(parsedDocument.body?.textContent || '');
    this.reportSubtitle = reportStats.subtitle || this.reportSubtitle;
    this.reportsSummary = reportStats.reportsSummary;
    this.settingsSummary = {
      autoRefresh: this.autoRefreshEnabled,
      defaultRange: reportStats.defaultRange || '24h'
    };

    this.syncSummaryMetrics(parsedDocument, recentMetrics, instanceMetrics);
  }

  private syncSummaryMetrics(
    parsedDocument: Document,
    recentMetrics: { totalRows: number; successRows: number },
    instanceMetrics: { activeInstances: number; instanceCapacity: number }
  ): void {
    const dashboardText = (parsedDocument.body?.textContent || '').replace(/\s+/g, ' ').trim();
    const recentRows = this.recentJobsData?.rows || [];
    const instanceRows = this.instancesData?.rows || [];

    const generatedAt =
      this.extractGeneratedTimestamp(dashboardText) || this.formatTimestamp(new Date());
    const lastJobsCount =
      this.extractCountForPhrase(dashboardText, /last\s+(\d+)\s+jobs?/i) ?? recentMetrics.totalRows ?? recentRows.length;
    const upToInstancesCount =
      this.extractCountForPhrase(dashboardText, /up to\s+(\d+)\s+instances?/i) ?? instanceMetrics.activeInstances ?? instanceRows.length;

    const totalJobs =
      this.extractValueBeforeLabel(dashboardText, 'Total Jobs') ?? recentMetrics.totalRows ?? recentRows.length;
    const successfulJobs =
      this.extractValueBeforeLabel(dashboardText, 'Successful') ?? recentMetrics.successRows ?? this.countSuccessfulJobs(recentRows);
    const totalPages =
      this.extractValueBeforeLabel(dashboardText, 'Total Pages') ?? this.sumNumericValues(recentRows, ['pages', 'page count']);
    const pagesOk =
      this.extractValueBeforeLabel(dashboardText, 'Pages OK') ?? this.sumPagesOk(recentRows);
    const avgOcrConfidence =
      this.extractPercentValue(dashboardText, 'Avg OCR Conf.') ?? this.averageNumericValues(recentRows, ['ocr confidence', 'ocr conf.', 'confidence']);
    const vmssCost =
      this.extractCurrencyValue(dashboardText, 'VMSS Cost (est.)') ?? 0;

    console.log('Mapped Total Jobs:', totalJobs);
    console.log('Mapped Successful:', successfulJobs);
    console.log('Mapped Pages:', totalPages);
    console.log('Mapped Pages OK:', pagesOk);
    console.log('Mapped Confidence:', avgOcrConfidence);
    console.log('Mapped Cost:', vmssCost);

    this.dashboardSummaryInfo = `Generated: ${generatedAt} · Last ${lastJobsCount} jobs · up to ${upToInstancesCount} instances`;
    this.dashboardSummaryCards = [
      { label: 'Total Jobs', value: this.formatInteger(totalJobs) },
      { label: 'Successful', value: this.formatInteger(successfulJobs) },
      { label: 'Total Pages', value: this.formatInteger(totalPages) },
      { label: 'Pages OK', value: this.formatInteger(pagesOk) },
      { label: 'Avg OCR Conf.', value: `${this.formatDecimal(avgOcrConfidence, 1)}%` },
      { label: 'VMSS Cost (est.)', value: this.formatCurrency(vmssCost) }
    ];
  }

  private extractTableMetrics(htmlFragment: string): { totalRows: number; successRows: number } {
    if (!htmlFragment) {
      return { totalRows: 0, successRows: 0 };
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlFragment, 'text/html');
      const rows = Array.from(doc.querySelectorAll('tbody tr'));
      const successRows = rows.filter((row) => /success/i.test(row.textContent || '')).length;
      return { totalRows: rows.length, successRows };
    } catch {
      return { totalRows: 0, successRows: 0 };
    }
  }

  private extractInstanceMetrics(htmlFragment: string): { activeInstances: number; instanceCapacity: number } {
    if (!htmlFragment) {
      return { activeInstances: 0, instanceCapacity: 0 };
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlFragment, 'text/html');
      const rows = Array.from(doc.querySelectorAll('tbody tr'));
      const activeInstances = rows.length;
      const instanceCapacity = Math.max(activeInstances, rows.reduce((sum, row) => sum + (row.textContent ? 1 : 0), 0));
      return { activeInstances, instanceCapacity };
    } catch {
      return { activeInstances: 0, instanceCapacity: 0 };
    }
  }

  private extractStageMetrics(htmlFragment: string): { ocrP95: number; stageSpread: number } {
    const numbers = this.extractNumbers(htmlFragment);
    const ocrP95 = numbers.find((value) => value > 0 && value < 60) ?? 0;
    const stageSpread = numbers.length > 1 ? Number((Math.max(...numbers) - Math.min(...numbers)).toFixed(1)) : 0;
    return { ocrP95, stageSpread };
  }

  private extractReportStats(text: string): { subtitle: string; defaultRange: string; reportsSummary: { exports: number; pdfReports: number; csvDownloads: number } } {
    const rows = this.extractNumbers(text);
    const exports = rows.filter((value) => value > 0).length;
    return {
      subtitle: this.reportSubtitle,
      defaultRange: this.hoursValue ? `${this.hoursValue}h` : this.daysValue ? `${this.daysValue}d` : '24h',
      reportsSummary: {
        exports,
        pdfReports: Math.max(0, exports - 1),
        csvDownloads: Math.max(0, exports - 2)
      }
    };
  }

  private extractGeneratedTimestamp(text: string): string | null {
    const match = text.match(/Generated:\s*([0-9]{4}-[0-9]{2}-[0-9]{2}\s+[0-9]{2}:[0-9]{2}:[0-9]{2})/i);
    return match?.[1] || null;
  }

  private extractCountForPhrase(text: string, pattern: RegExp): number | null {
    const match = text.match(pattern);
    if (!match) {
      return null;
    }
    const numeric = Number(match[1]);
    return Number.isFinite(numeric) ? numeric : null;
  }

  private extractValueBeforeLabel(text: string, label: string): number | null {
    const pattern = new RegExp(`([$]?[0-9][0-9,]*(?:\\.[0-9]+)?%?)\\s*${this.escapeRegExp(label)}`, 'i');
    const match = text.match(pattern);
    if (!match) {
      return null;
    }
    return this.parseNumericValue(match[1]);
  }

  private extractPercentValue(text: string, label: string): number | null {
    const value = this.extractValueBeforeLabel(text, label);
    return value;
  }

  private extractCurrencyValue(text: string, label: string): number | null {
    const value = this.extractValueBeforeLabel(text, label);
    return value;
  }

  private sumNumericValues(rows: Array<{ [key: string]: string }>, aliases: string[]): number {
    return rows.reduce((sum, row) => sum + this.parseNumericValue(this.pickRecentJobValue(row, aliases)), 0);
  }

  private sumPagesOk(rows: Array<{ [key: string]: string }>): number {
    const successfulRows = rows.filter((row) => /success/i.test(this.pickRecentJobValue(row, ['status']) || this.rowText(row)));
    return successfulRows.reduce((sum, row) => sum + this.parseNumericValue(this.pickRecentJobValue(row, ['pages', 'page count'])), 0);
  }

  private countSuccessfulJobs(rows: Array<{ [key: string]: string }>): number {
    return rows.filter((row) => /success/i.test(this.pickRecentJobValue(row, ['status']) || this.rowText(row))).length;
  }

  private averageNumericValues(rows: Array<{ [key: string]: string }>, aliases: string[]): number {
    const values = rows
      .map((row) => this.parseNumericValue(this.pickRecentJobValue(row, aliases)))
      .filter((value) => Number.isFinite(value) && value > 0);
    if (!values.length) {
      return 0;
    }
    return Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(1));
  }

  private parseNumericValue(value: string | number | null | undefined): number {
    if (value === null || value === undefined) {
      return 0;
    }
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }
    const cleaned = String(value).replace(/[^0-9.\-]/g, '');
    const numeric = Number(cleaned);
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private parseDurationSeconds(value: string | number | null | undefined): number {
    if (value === null || value === undefined) {
      return 0;
    }

    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : 0;
    }

    const text = String(value).trim().toLowerCase();
    if (!text) {
      return 0;
    }

    const minuteMatch = text.match(/(\d+(?:\.\d+)?)\s*m/);
    const secondMatch = text.match(/(\d+(?:\.\d+)?)\s*s/);
    if (minuteMatch || secondMatch) {
      const minutes = Number(minuteMatch?.[1] || '0');
      const seconds = Number(secondMatch?.[1] || '0');
      return (Number.isFinite(minutes) ? minutes * 60 : 0) + (Number.isFinite(seconds) ? seconds : 0);
    }

    const numeric = Number(text.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private percentile(values: number[], percentile: number): number {
    if (!values.length) {
      return 0;
    }

    const sorted = [...values].sort((left, right) => left - right);
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * percentile) - 1));
    return Number(sorted[index].toFixed(1));
  }

  private pickParsedValue(row: Record<string, string>, aliases: string[]): string {
    const normalizedAliases = aliases.map((alias) => this.normalizeKey(alias));
    for (const alias of normalizedAliases) {
      if (row[alias]) {
        return row[alias];
      }
    }

    for (const [key, value] of Object.entries(row)) {
      if (normalizedAliases.some((alias) => key.includes(alias) || alias.includes(key))) {
        if (value) {
          return value;
        }
      }
    }

    return '';
  }

  private normalizeKey(value: string): string {
    return (value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  private formatInteger(value: number): string {
    return Number.isFinite(value) ? new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value) : '0';
  }

  private formatDecimal(value: number, fractionDigits: number): string {
    return Number.isFinite(value)
      ? new Intl.NumberFormat('en-US', { minimumFractionDigits: fractionDigits, maximumFractionDigits: fractionDigits }).format(value)
      : '0.0';
  }

  private formatCurrency(value: number): string {
    return Number.isFinite(value)
      ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(value)
      : '$0.0000';
  }

  private formatTimestamp(date: Date): string {
    const pad = (num: number): string => String(num).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  private rowText(row: Record<string, string>): string {
    return Object.values(row).join(' ');
  }

  private escapeRegExp(value: string): string {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private extractNumbers(text: string): number[] {
    return (text.match(/\d+(?:\.\d+)?/g) || []).map((value) => Number(value));
  }
  // Apply the Angular-driven filter values and reload the dashboard
  applyFilters(): void {
    const opts: any = {};
    
    // Clear stale filter state before constructing API requests.
    // Remove: start_dt, end_dt, window unless the user explicitly selected Days or Date Range.
    if (this.activeExplicitFilter === 'other') {
      this.daysValue = null;
      this.startDtValue = '';
      this.endDtValue = '';
      this.hoursValue = null;
    } else if (this.activeExplicitFilter === 'days') {
      this.startDtValue = '';
      this.endDtValue = '';
      this.hoursValue = null;
    } else if (this.activeExplicitFilter === 'dates') {
      this.daysValue = null;
      this.hoursValue = null;
    } else if (this.activeExplicitFilter === 'hours') {
      this.daysValue = null;
      this.startDtValue = '';
      this.endDtValue = '';
    }

    // Mutually exclusive date/time filters:
    // If hours are selected, clear days and manual dates
    if (this.hoursValue !== null && this.hoursValue !== undefined && !Number.isNaN(this.hoursValue)) {
      opts.hours = Number(this.hoursValue);
      this.daysValue = null;
      this.startDtValue = '';
      this.endDtValue = '';
    } 
    // If days are selected, clear hours and manual dates
    else if (this.daysValue !== null && this.daysValue !== undefined && !Number.isNaN(this.daysValue)) {
      opts.window = `${Number(this.daysValue)}d`;
      this.hoursValue = null;
      this.startDtValue = '';
      this.endDtValue = '';
    }
    // If manual dates are selected, clear hours and days
    else if ((this.startDtValue && String(this.startDtValue).trim() !== '') || (this.endDtValue && String(this.endDtValue).trim() !== '')) {
      if (this.startDtValue && String(this.startDtValue).trim() !== '') opts.start_dt = String(this.startDtValue).trim();
      if (this.endDtValue && String(this.endDtValue).trim() !== '') opts.end_dt = String(this.endDtValue).trim();
      this.hoursValue = null;
      this.daysValue = null;
    }
    
    if (this.fileId && String(this.fileId).trim() !== '') {
      opts.file_id = String(this.fileId).trim();
    }
    
    if (this.jobsCount !== null && this.jobsCount !== undefined && !Number.isNaN(this.jobsCount)) {
      opts.jobs = Number(this.jobsCount);
    }
    if (this.instancesCount !== null && this.instancesCount !== undefined && !Number.isNaN(this.instancesCount)) {
      opts.instances = Number(this.instancesCount);
    }
    if (this.selectedOrganizations && this.selectedOrganizations.length > 0) {
      opts.organization = this.selectedOrganizations.join(',');
    }

    console.log('Top Filters Applied');
    console.log({
      days: this.daysValue,
      start: this.startDtValue,
      end: this.endDtValue
    });

    const azureFilters = {
      days: this.daysValue,
      startDt: this.startDtValue,
      endDt: this.endDtValue,
      file_id: this.fileId && String(this.fileId).trim() !== '' ? String(this.fileId).trim() : undefined,
      jobs: this.jobsCount !== null && !Number.isNaN(this.jobsCount) ? Number(this.jobsCount) : undefined,
      instances: this.instancesCount !== null && !Number.isNaN(this.instancesCount) ? Number(this.instancesCount) : undefined,
      organization: this.selectedOrganizations && this.selectedOrganizations.length > 0 ? this.selectedOrganizations.join(',') : undefined,
      hours: this.hoursValue !== null && !Number.isNaN(this.hoursValue) ? Number(this.hoursValue) : undefined
    };

    // eslint-disable-next-line no-console
    console.log('Applying filters', opts);

    if (Object.keys(opts).length > 0) {
      this.loadDashboard(opts, azureFilters);
    } else {
      this.loadDashboard(undefined, azureFilters);
    }
  }

  clearFilters(): void {
    this.hoursValue = null;
    this.daysValue = null;
    this.startDtValue = '';
    this.endDtValue = '';
    this.fileId = '';
    this.jobsCount = null;
    this.instancesCount = null;
    this.instanceFilter = 'all';
    this.autoRefreshEnabled = true;
    this.tableSearch = '';
    this.tableStatus = 'all';
    this.tableStage = 'all';
    this.tableSort = 'newest';
    this.tablePage = 1;
    this.tablePageSize = 8;
    this.selectedOrganizations = [];
    this.orgSearch = '';
    this.orgDropdownOpen = false;

    this.loadDashboard({ window: '1d' }, { reset: true });
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.top-filter--organization .org-multiselect')) {
      this.orgDropdownOpen = false;
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.orgDropdownOpen = false;
    }
  }

  get orgLabel(): string {
    const count = this.selectedOrganizations.length;
    if (count === 0) return 'All';
    if (count === 1) return this.selectedOrganizations[0];
    return `${this.selectedOrganizations[0]} +${count - 1}`;
  }

  get orgSelectAllState(): boolean {
    return this.allOrganizations.length > 0 &&
      this.allOrganizations.every(o => this.selectedOrganizations.includes(o));
  }

  get filteredOrgOptions(): string[] {
    const s = this.orgSearch.trim().toLowerCase();
    return s ? this.allOrganizations.filter(o => o.toLowerCase().includes(s)) : this.allOrganizations;
  }

  toggleOrgDropdown(event: MouseEvent): void {
    event.stopPropagation();
    this.orgDropdownOpen = !this.orgDropdownOpen;
  }

  toggleOrgOption(org: string): void {
    this.onFilterInteract('other');
    const idx = this.selectedOrganizations.indexOf(org);
    if (idx === -1) {
      this.selectedOrganizations = [...this.selectedOrganizations, org];
    } else {
      this.selectedOrganizations = this.selectedOrganizations.filter(o => o !== org);
    }
  }

  toggleOrgSelectAll(): void {
    this.onFilterInteract('other');
    if (this.orgSelectAllState) {
      this.selectedOrganizations = [];
    } else {
      this.selectedOrganizations = [...this.allOrganizations];
    }
  }

  isOrgSelected(org: string): boolean {
    return this.selectedOrganizations.includes(org);
  }

  // Sidebar-driven section changes are handled via query params; see ngOnInit subscription.

  onTableFiltersChange(): void {
    this.tablePage = 1;
    this.renderTableViews();
  }

  onRecentFiltersChange(): void {
    this.applyRecentCompactFilters();
  }

  onInstancesFiltersChange(): void {
    this.instancesFilters.page = 1;
    this.renderTableViews();
  }

  onQueueFiltersChange(): void {
    this.queueFilters.page = 1;
    if (this.queueData) {
      const result = this.filterAndRenderTableFromData(this.queueData, this.queueFilters);
      this.queueHealthHtml = result.html;
    }
  }

  applyRecentCompactFilters(): void {
    this.recentCompactApplied = { ...this.recentCompactDraft };
    this.recentCompactPage = 1;
    this.syncRecentJobsViews();
  }

  resetRecentCompactFilters(): void {
    this.recentCompactDraft = {
      fileId: 'all',
      search: ''
    };
    this.applyRecentCompactFilters();
  }

  onRecentCompactPageChange(page: number): void {
    this.recentCompactPage = page;
    this.syncRecentJobsViews();
  }

  onRecentCompactPageSizeChange(): void {
    this.recentCompactPage = 1;
    this.syncRecentJobsViews();
  }

  applyRecentExpandedFilters(): void {
    this.recentExpandedFilters.page = 1;
    this.syncRecentJobsViews();
  }

  resetRecentExpandedFilters(): void {
    this.recentExpandedFilters = {
      jobId: '',
      fileId: '',
      pages: '',
      size: '',
      dpi: '',
      queueWait: '',
      totalTime: '',
      ocrConfidence: '',
      handledBy: '',
      retries: '',
      page: 1,
      pageSize: 5
    };
    this.syncRecentJobsViews();
  }

  onRecentExpandedPageChange(page: number): void {
    this.recentExpandedFilters.page = page;
    this.syncRecentJobsViews();
  }

  onRecentExpandedPageSizeChange(): void {
    this.recentExpandedFilters.page = 1;
    this.syncRecentJobsViews();
  }

  closeViewAll(): void {
    this.activeSection = 'overview';
    this.viewAllType = null;
  }

  private syncRecentJobsViews(): void {
    const parsedRows = this.recentJobsData?.rows || [];
    const fileIds = new Set<string>();

    const compactFiltered = this.filterRecentJobRows(parsedRows, 'compact');
    compactFiltered.forEach((row) => {
      const fileId = this.pickRecentJobValue(this.normalizeRecentJobRow(row), ['file id', 'fileid', 'file']);
      if (fileId) {
        fileIds.add(fileId);
      }
    });

    this.recentCompactFileIds = Array.from(fileIds).sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));

    const compactTotalRows = compactFiltered.length;
    const compactTotalPages = Math.max(1, Math.ceil(compactTotalRows / this.recentCompactPageSize));
    const compactPage = Math.min(Math.max(this.recentCompactPage, 1), compactTotalPages);
    const compactStart = (compactPage - 1) * this.recentCompactPageSize;
    const compactPageRows = compactFiltered.slice(compactStart, compactStart + this.recentCompactPageSize);

    this.recentCompactPage = compactPage;
    this.recentCompactTotalRows = compactTotalRows;
    this.recentCompactTotalPages = compactTotalPages;
    this.recentCompactRows = compactPageRows.map((row) => this.mapRecentJobRow(row, this.recentCompactColumns));
    this.recentCompactSummary = compactTotalRows === 0
      ? 'Showing 0 to 0 of 0 rows'
      : `Showing ${compactStart + 1} to ${Math.min(compactStart + compactPageRows.length, compactTotalRows)} of ${compactTotalRows} rows`;

    const expandedFiltered = this.filterRecentJobRows(parsedRows, 'expanded');
    const expandedTotalRows = expandedFiltered.length;
    const expandedTotalPages = Math.max(1, Math.ceil(expandedTotalRows / this.recentExpandedFilters.pageSize));
    const expandedPage = Math.min(Math.max(this.recentExpandedFilters.page, 1), expandedTotalPages);
    const expandedStart = (expandedPage - 1) * this.recentExpandedFilters.pageSize;
    const expandedPageRows = expandedFiltered.slice(expandedStart, expandedStart + this.recentExpandedFilters.pageSize);

    this.recentExpandedFilters.page = expandedPage;
    this.recentExpandedTotalRows = expandedTotalRows;
    this.recentExpandedTotalPages = expandedTotalPages;
    this.recentExpandedRows = expandedPageRows.map((row) => this.mapRecentJobRow(row, this.recentExpandedColumns));
    this.recentExpandedSummary = expandedTotalRows === 0
      ? 'Showing 0 to 0 of 0 rows'
      : `Showing ${expandedStart + 1} to ${Math.min(expandedStart + expandedPageRows.length, expandedTotalRows)} of ${expandedTotalRows} rows`;
  }

  private filterRecentJobRows(rows: Array<{ [key: string]: string }>, mode: 'compact' | 'expanded'): Array<{ [key: string]: string }> {
    const compactFilters = this.recentCompactApplied;
    const expandedFilters = this.recentExpandedFilters;
    const compactSearch = compactFilters.search.trim().toLowerCase();

    return rows.filter((row) => {
      const normalizedRow = this.normalizeRecentJobRow(row);
      const jobId = this.pickRecentJobValue(normalizedRow, ['job id', 'jobid', 'job']);
      const fileId = this.pickRecentJobValue(normalizedRow, ['file id', 'fileid', 'file']);

      if (mode === 'compact') {
        if (compactFilters.fileId && compactFilters.fileId !== 'all' && fileId.toLowerCase() !== compactFilters.fileId.toLowerCase()) {
          return false;
        }

        if (compactSearch && !`${jobId} ${fileId}`.toLowerCase().includes(compactSearch)) {
          return false;
        }

        return true;
      }

      const matchesColumn = (value: string, filterValue: string): boolean => {
        if (!filterValue.trim()) {
          return true;
        }
        return value.toLowerCase().includes(filterValue.trim().toLowerCase());
      };

      if (!matchesColumn(jobId, expandedFilters.jobId)) return false;
      if (!matchesColumn(fileId, expandedFilters.fileId)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['pages', 'page count']), expandedFilters.pages)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['size', 'file size']), expandedFilters.size)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['dpi']), expandedFilters.dpi)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['queue wait', 'p95 queue wait', 'wait time']), expandedFilters.queueWait)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['total time', 'p95 proc time', 'processing time']), expandedFilters.totalTime)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['ocr conf.', 'ocr confidence', 'confidence']), expandedFilters.ocrConfidence)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['handled by', 'instance', 'role']), expandedFilters.handledBy)) return false;
      if (!matchesColumn(this.pickRecentJobValue(normalizedRow, ['retries']), expandedFilters.retries)) return false;

      return true;
    });
  }

  private mapRecentJobRow(row: { [key: string]: string }, columns: RecentJobColumnDef[]): RecentJobViewRow {
    const normalizedRow = this.normalizeRecentJobRow(row);
    const values: Record<string, string> = {};

    columns.forEach((column) => {
      values[column.key] = this.pickRecentJobValue(normalizedRow, column.aliases);
    });

    return { values };
  }

  private normalizeRecentJobRow(row: { [key: string]: string }): Record<string, string> {
    const normalized: Record<string, string> = {};
    Object.entries(row).forEach(([key, value]) => {
      normalized[this.normalizeRecentJobKey(key)] = value;
    });
    return normalized;
  }

  private pickRecentJobValue(row: Record<string, string>, aliases: string[]): string {
    const normalizedAliases = aliases.map((alias) => this.normalizeRecentJobKey(alias));
    for (const alias of normalizedAliases) {
      const value = row[alias];
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        return String(value).trim();
      }
    }

    for (const [key, value] of Object.entries(row)) {
      if (normalizedAliases.some((alias) => key.includes(alias) || alias.includes(key))) {
        if (value !== undefined && value !== null && String(value).trim() !== '') {
          return String(value).trim();
        }
      }
    }

    return '';
  }

  private normalizeRecentJobKey(value: string): string {
    return (value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  // Return HTML for the active View All page using the current viewAllFilters
  getViewAllHtml(): string {
    if (!this.viewAllType) return '';
    const parsed = this.viewAllType === 'recent' ? this.recentJobsData : this.viewAllType === 'instances' ? this.instancesData : this.viewAllType === 'queue' ? this.queueData : this.stageData;
    if (!parsed) return '<div class="empty">No data available for this view.</div>';
    const result = this.filterAndRenderTableFromData(parsed, {
      search: this.viewAllFilters.search || '',
      status: this.viewAllFilters.status || 'all',
      stage: this.viewAllFilters.stage || 'all',
      sort: this.viewAllFilters.sort || 'newest',
      page: this.viewAllFilters.page || 1,
      pageSize: this.viewAllFilters.pageSize || 20
    });
    return result.html || '<div class="empty">No rows match the current filters.</div>';
  }

  prevTablePage(): void {
    if (this.tablePage <= 1) {
      return;
    }

    this.tablePage -= 1;
    this.renderTableViews();
  }

  nextTablePage(): void {
    if (this.tablePage >= this.tableTotalPages) {
      return;
    }

    this.tablePage += 1;
    this.renderTableViews();
  }

  private renderTableViews(): void {
    // Use per-widget filters and structured datasets when available
    const recentResult = this.recentJobsData
      ? this.filterAndRenderTableFromData(this.recentJobsData, this.recentFilters)
      : this.renderFilteredTableFragment(this.recentJobsSourceHtml || this.recentJobsHtml, {
        search: this.tableSearch,
        status: this.tableStatus,
        stage: this.tableStage,
        sort: this.tableSort,
        page: this.tablePage,
        pageSize: this.tablePageSize
      });

    const instanceResult = this.instancesData
      ? this.filterAndRenderTableFromData(this.instancesData, this.instancesFilters)
      : this.renderFilteredTableFragment(this.instancesSourceHtml || this.instancesHtml, {
        search: this.tableSearch,
        status: this.tableStatus,
        stage: this.tableStage,
        sort: this.tableSort,
        page: this.tablePage,
        pageSize: this.tablePageSize
      });

    this.recentJobsHtml = recentResult.html || this.recentJobsSourceHtml;
    this.instancesHtml = instanceResult.html || this.instancesSourceHtml;

    const activeResult = this.activeSection === 'instances' ? instanceResult : recentResult;
    this.tableTotalRows = activeResult.totalRows;
    this.tableTotalPages = activeResult.totalPages;

    if (activeResult.totalRows === 0) {
      this.tableSummary = 'No rows match the current filters';
      return;
    }

    const startIndex = (activeResult.page - 1) * this.tablePageSize + 1;
    const endIndex = Math.min(startIndex + activeResult.visibleRows - 1, activeResult.totalRows);
    this.tableSummary = `Showing ${startIndex}-${endIndex} of ${activeResult.totalRows} rows`;
  }

  private renderFilteredTableFragment(
    htmlFragment: string,
    options: { search: string; status: string; stage: string; sort: string; page: number; pageSize: number }
  ): { html: string; totalRows: number; totalPages: number; visibleRows: number; page: number } {
    if (!htmlFragment) {
      return { html: '', totalRows: 0, totalPages: 1, visibleRows: 0, page: 1 };
    }

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlFragment, 'text/html');
      const table = doc.querySelector('table');

      if (!table) {
        return { html: htmlFragment, totalRows: 0, totalPages: 1, visibleRows: 0, page: 1 };
      }

      const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th'));
      const headers = headerCells.map((cell) => (cell.textContent || '').trim().toLowerCase());
      const statusIndex = headers.findIndex((value) => value === 'status');
      const stageIndex = headers.findIndex((value) => value.includes('stage'));
      const roleIndex = headers.findIndex((value) => value === 'role');
      const rows = Array.from(table.querySelectorAll('tbody tr'));
      const normalizedSearch = options.search.trim().toLowerCase();

      const filteredRows = rows.filter((row) => {
        const cells = Array.from(row.children).filter((child) => child.tagName === 'TD' || child.tagName === 'TH');
        const rowText = (row.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();

        if (normalizedSearch && !rowText.includes(normalizedSearch)) {
          return false;
        }

        if (options.status !== 'all' && statusIndex >= 0) {
          const statusText = (cells[statusIndex]?.textContent || '').trim().toLowerCase();
          if (!statusText.includes(options.status)) {
            return false;
          }
        }

        if (options.stage !== 'all') {
          const stageCell = cells[stageIndex >= 0 ? stageIndex : roleIndex >= 0 ? roleIndex : -1];
          const stageText = (stageCell?.textContent || '').trim().toLowerCase();
          if (!stageText.includes(options.stage)) {
            return false;
          }
        }

        if (this.instanceFilter !== 'all' && !rowText.includes(this.instanceFilter.trim().toLowerCase())) {
          return false;
        }

        return true;
      });

      const sortRows = [...filteredRows];
      const compareText = (left: string, right: string): number => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });

      if (options.sort === 'newest') {
        sortRows.reverse();
      } else if (options.sort === 'status' && statusIndex >= 0) {
        sortRows.sort((left, right) => compareText(
          (left.children[statusIndex]?.textContent || '').trim(),
          (right.children[statusIndex]?.textContent || '').trim()
        ));
      } else if (options.sort === 'stage' && (stageIndex >= 0 || roleIndex >= 0)) {
        const index = stageIndex >= 0 ? stageIndex : roleIndex;
        sortRows.sort((left, right) => compareText(
          (left.children[index]?.textContent || '').trim(),
          (right.children[index]?.textContent || '').trim()
        ));
      } else {
        sortRows.sort((left, right) => compareText(
          (left.children[0]?.textContent || '').trim(),
          (right.children[0]?.textContent || '').trim()
        ));
      }

      const totalRows = sortRows.length;
      const totalPages = Math.max(1, Math.ceil(totalRows / options.pageSize));
      const page = Math.min(Math.max(options.page, 1), totalPages);
      const startIndex = (page - 1) * options.pageSize;
      const pageRows = sortRows.slice(startIndex, startIndex + options.pageSize);

      const body = table.querySelector('tbody') || doc.createElement('tbody');
      body.innerHTML = '';

      if (pageRows.length === 0) {
        const emptyRow = doc.createElement('tr');
        const emptyCell = doc.createElement('td');
        emptyCell.colSpan = Math.max(headers.length, 1);
        emptyCell.className = 'table-empty-cell';
        emptyCell.textContent = 'No rows match the current filters.';
        emptyRow.appendChild(emptyCell);
        body.appendChild(emptyRow);
      } else {
        pageRows.forEach((row) => body.appendChild(row.cloneNode(true)));
      }

      if (!table.querySelector('tbody')) {
        table.appendChild(body);
      }

      return {
        html: doc.body.innerHTML || htmlFragment,
        totalRows,
        totalPages,
        visibleRows: pageRows.length,
        page
      };
    } catch {
      return { html: htmlFragment, totalRows: 0, totalPages: 1, visibleRows: 0, page: 1 };
    }
  }

  private extractAndRemoveSection(parsedDocument: Document, titleKeywords: string[]): string {
    const headingSelectors = 'h1,h2,h3,h4';
    const headings = Array.from(parsedDocument.querySelectorAll(headingSelectors));

    const match = headings.find((h) => {
      const text = (h.textContent || '').trim().toLowerCase();
      return titleKeywords.some((k) => text.includes(k));
    });

    if (!match) {
      return '';
    }

    // If section is inside a panel, move the full panel content into the tab
    // and remove that panel from the remaining header HTML to avoid empty placeholders.
    const panel = match.closest('.panel');
    if (panel) {
      const panelHtml = panel.outerHTML.trim();
      panel.remove();
      return panelHtml;
    }

    const container = parsedDocument.createElement('div');
    container.className = 'extracted-section';

    // collect the heading and following siblings until next heading of same/greater level
    let node: ChildNode | null = match;
    while (node) {
      const current = node as HTMLElement;
      // stop if this node is a heading (other than the first match) that likely starts the next section
      if (node !== match && current.nodeType === Node.ELEMENT_NODE && /^H[1-4]$/.test(current.tagName)) {
        break;
      }

      const toAppend = node.cloneNode(true) as ChildNode;
      container.appendChild(toAppend);

      const next: ChildNode | null = node.nextSibling;
      // remove the original node from the parsed document to avoid duplicates
      node.parentNode?.removeChild(node);
      node = next;
    }

    return container.innerHTML.trim();
  }

  // Add Start Time and End Time columns to any tables contained in the given HTML fragment.
  // This keeps the original styling but adds two empty columns at the end of each table row.
  private addStartEndColumnsToRecentJobs(htmlFragment: string): string {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlFragment, 'text/html');
      const tables = Array.from(doc.querySelectorAll('table'));
      tables.forEach((table) => {
        const headerTexts = Array.from(table.querySelectorAll('th')).map((th) => (th.textContent || '').trim().toLowerCase());
        const hasStart = headerTexts.includes('start time');
        const hasEnd = headerTexts.includes('end time');
        if (hasStart && hasEnd) {
          return;
        }

        // add header cells
        const thead = table.querySelector('thead');
        if (thead) {
          const headerRow = thead.querySelector('tr') || thead.querySelector('th')?.parentElement;
          if (headerRow) {
            const th1 = doc.createElement('th');
            th1.textContent = 'Start Time';
            const th2 = doc.createElement('th');
            th2.textContent = 'End Time';
            headerRow.appendChild(th1);
            headerRow.appendChild(th2);
          }
        } else {
          // fallback: first row in tbody or first tr
          const firstRow = table.querySelector('tr');
          if (firstRow) {
            const th1 = doc.createElement('th');
            th1.textContent = 'Start Time';
            const th2 = doc.createElement('th');
            th2.textContent = 'End Time';
            firstRow.appendChild(th1);
            firstRow.appendChild(th2);
          }
        }

        // add empty cells for each body row
        const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
        if (bodyRows.length === 0) {
          // maybe rows are direct children
          const directRows = Array.from(table.querySelectorAll('tr')).slice(1); // skip header
          directRows.forEach((r) => {
            const td1 = doc.createElement('td');
            td1.textContent = '';
            const td2 = doc.createElement('td');
            td2.textContent = '';
            r.appendChild(td1);
            r.appendChild(td2);
          });
        } else {
          bodyRows.forEach((r) => {
            const td1 = doc.createElement('td');
            td1.textContent = '';
            const td2 = doc.createElement('td');
            td2.textContent = '';
            r.appendChild(td1);
            r.appendChild(td2);
          });
        }
      });

      return doc.body.innerHTML || htmlFragment;
    } catch (err) {
      // on error, return original fragment
      return htmlFragment;
    }
  }

  // Remove only the legacy backend filter strip (timing + file-id filter controls).
  private removeBackendFilterControls(parsedDocument: Document): void {
    const all = Array.from(parsedDocument.querySelectorAll('*')) as HTMLElement[];

    const candidates = all.filter((el) => {
      const text = (el.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (!text) return false;

      const hasTiming = text.includes('6h') && text.includes('1 day') && text.includes('5 day');
      const hasFileFilter = text.includes('file id') && text.includes('filter');
      const smallControlBlock = text.length <= 240;

      return (hasTiming || hasFileFilter) && smallControlBlock;
    });

    candidates
      .sort((a, b) => (a.textContent || '').length - (b.textContent || '').length)
      .forEach((el) => {
        if (!el.isConnected) return;
        const tag = el.tagName.toLowerCase();
        if (tag === 'table' || tag === 'h1' || tag === 'h2' || tag === 'h3') return;

        const hasInteractiveChildren = !!el.querySelector('button, a, input, select');
        const hasClassHint = /(filter|toolbar|controls|window)/i.test(el.className || '');
        if (hasInteractiveChildren || hasClassHint) {
          el.remove();
        }
      });

    // Fallback cleanup for standalone legacy labels/buttons.
    Array.from(parsedDocument.querySelectorAll('button, a, span, label')).forEach((node) => {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim().toLowerCase();
      if (text === '6h' || text === '1 day' || text === '5 days' || text === 'all' || text === 'file id: filter') {
        node.remove();
      }
    });
  }

  private removeEmptySummaryCards(parsedDocument: Document, maxToRemove = 3): void {
    const isEmpty = (el: Element): boolean => {
      const text = (el.textContent || '').replace(/\u00A0/g, '').trim();
      const hasImages = !!el.querySelector('img, svg, picture');
      const hasTables = !!el.querySelector('table');
      // also consider small decorative text as empty
      return !hasImages && !hasTables && text.length === 0;
    };

    let removed = 0;

    // BFS search up to a limited depth for candidate parents (to catch nested metric containers)
    const maxDepth = 3;
    const queue: Array<{ el: Element; depth: number }> = [{ el: parsedDocument.body, depth: 0 }];

    while (queue.length > 0 && removed < maxToRemove) {
      const { el, depth } = queue.shift() as { el: Element; depth: number };
      if (!el) continue;

      // only examine element children
      const children = Array.from(el.children);
      if (children.length >= 3) {
        // scan for runs of empty consecutive siblings of length >=3
        let runStart = -1;
        for (let i = 0; i < children.length && removed < maxToRemove; i++) {
          if (isEmpty(children[i])) {
            if (runStart < 0) runStart = i;
          } else if (runStart >= 0) {
            const runLength = i - runStart;
            if (runLength >= 3) {
              const toRemove = Math.min(runLength, maxToRemove - removed);
              for (let r = 0; r < toRemove; r++) {
                const idx = runStart; // removing shifts next into this index
                if (children[idx]) {
                  children[idx].remove();
                  removed += 1;
                }
              }
            }
            runStart = -1;
          }
        }

        // handle run reaching end
        if (runStart >= 0 && removed < maxToRemove) {
          const runLength = children.length - runStart;
          if (runLength >= 3) {
            const toRemove = Math.min(runLength, maxToRemove - removed);
            for (let r = 0; r < toRemove; r++) {
              const idx = runStart;
              if (children[idx]) {
                children[idx].remove();
                removed += 1;
              }
            }
          }
        }
      }

      // enqueue child elements if depth allows
      if (depth < maxDepth) {
        for (const child of Array.from(el.children)) {
          queue.push({ el: child, depth: depth + 1 });
        }
      }
    }
  }

  private removeEmptySiblingsBeforeTarget(parsedDocument: Document, targetKeywords: string[], maxToRemove = 3): void {
    const body = parsedDocument.body;
    if (!body) return;

    const allElements = Array.from(body.querySelectorAll('*'));
    const lower = (s: string) => (s || '').toLowerCase();

    const target = allElements.find((el) => {
      const text = lower(el.textContent || '');
      return targetKeywords.some((k) => text.includes(k));
    });

    if (!target) return;

    let removed = 0;
    let sibling = target.previousElementSibling;
    while (sibling && removed < maxToRemove) {
      const text = (sibling.textContent || '').replace(/\u00A0/g, '').trim();
      const hasMedia = !!sibling.querySelector('img, svg, picture, table');
      if (!hasMedia && text.length === 0) {
        const toRemove = sibling;
        sibling = sibling.previousElementSibling;
        toRemove.remove();
        removed += 1;
        continue;
      }
      // stop when we hit a non-empty sibling
      break;
    }
  }

  private removeStatusColumn(parsedDocument: Document): void {
    const tables = Array.from(parsedDocument.querySelectorAll('table'));
    const statusTable = tables.find((table) =>
      Array.from(table.querySelectorAll('th')).some((headerCell) =>
        headerCell.textContent?.trim().toLowerCase() === 'status'
      )
    );

    if (!statusTable) {
      return;
    }

    statusTable.querySelectorAll('tr').forEach((row) => {
      const cells = Array.from(row.children).filter((child) =>
        child.tagName === 'TH' || child.tagName === 'TD'
      );

      const statusCell = cells[cells.length - 1];

      if (statusCell && statusCell.textContent?.trim().toLowerCase() === 'status') {
        statusCell.remove();
        return;
      }

      if (statusCell) {
        statusCell.remove();
      }
    });
  }

  private removeInstanceColumns(parsedDocument: Document, columnNames: string[]): void {
    const tables = Array.from(parsedDocument.querySelectorAll('table'));
    const instanceTable = tables.find((table) =>
      Array.from(table.querySelectorAll('th')).some((headerCell) =>
        headerCell.textContent?.trim().toLowerCase() === 'instance id'
      )
    );

    if (!instanceTable) {
      return;
    }

    const headerCells = Array.from(instanceTable.querySelectorAll('thead th, tr:first-child th'));
    const targetIndexes = headerCells
      .map((cell, index) => ({
        index,
        label: cell.textContent?.trim().toLowerCase() ?? ''
      }))
      .filter(({ label }) => columnNames.includes(label))
      .map(({ index }) => index)
      .sort((a, b) => b - a);

    if (!targetIndexes.length) {
      return;
    }

    instanceTable.querySelectorAll('tr').forEach((row) => {
      const cells = Array.from(row.children).filter((child) =>
        child.tagName === 'TH' || child.tagName === 'TD'
      );

      targetIndexes.forEach((index) => {
        if (cells[index]) {
          cells[index].remove();
        }
      });
    });
  }

  private syncDocumentMetadata(parsedDocument: Document): void {
    if (parsedDocument.title) {
      this.document.title = parsedDocument.title;
    }

    if (parsedDocument.body?.className) {
      this.document.body.className = `${parsedDocument.body.className} ${this.themeMarker}`.trim();
      return;
    }

    this.document.body.className = this.themeMarker;
  }

  // Parse the first table from an HTML fragment into structured headers + row objects
  private parseTableToObjects(htmlFragment: string): { headers: string[]; rows: Array<{ [key: string]: string }> } | null {
    if (!htmlFragment) return null;
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(htmlFragment, 'text/html');
      const table = doc.querySelector('table');
      if (!table) return null;

      const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th'));
      const headers = headerCells.length
        ? headerCells.map((h) => (h.textContent || '').trim())
        : Array.from(table.querySelectorAll('tr:first-child td')).map((h) => (h.textContent || '').trim());

      const rows = Array.from(table.querySelectorAll('tbody tr')).map((tr) => {
        const cells = Array.from(tr.querySelectorAll('td,th'));
        const obj: { [key: string]: string } = {};
        for (let i = 0; i < headers.length; i++) {
          const key = (headers[i] || `col${i}`).toLowerCase();
          const cell = cells[i] as HTMLTableCellElement | undefined;
          const isFileLinkColumn = key === 'file link' || key === 'file_link';
          if (isFileLinkColumn) {
            obj[key] = cell?.querySelector('a[href]')?.getAttribute('href')?.trim() || '';
          } else {
            obj[key] = (cell?.textContent || '').trim();
          }
        }
        return obj;
      });

      return { headers, rows };
    } catch {
      return null;
    }
  }

  // Filter, sort, paginate a parsed dataset and return HTML for the table portion and metadata
  private filterAndRenderTableFromData(
    parsed: { headers: string[]; rows: Array<{ [key: string]: string }> },
    filters: { search?: string; status?: string; instance?: string; role?: string; stage?: string; sort?: string; page?: number; pageSize?: number }
  ): { html: string; totalRows: number; totalPages: number; visibleRows: number; page: number } {
    if (!parsed) return { html: '', totalRows: 0, totalPages: 1, visibleRows: 0, page: 1 };

    const rows = parsed.rows.slice();
    const normalizedSearch = (filters.search || '').trim().toLowerCase();

    let filtered = rows.filter((r) => {
      const rowText = Object.values(r).join(' ').toLowerCase();
      if (normalizedSearch && !rowText.includes(normalizedSearch)) return false;

      if (filters.status && filters.status !== 'all') {
        const statusKeys = Object.keys(r).filter((k) => k.includes('status'));
        if (statusKeys.length) {
          const val = (r[statusKeys[0]] || '').toLowerCase();
          if (!val.includes(filters.status)) return false;
        }
      }

      if (filters.instance && filters.instance !== 'all') {
        const instKeys = Object.keys(r).filter((k) => k.includes('instance') || k.includes('host'));
        if (instKeys.length) {
          const val = (r[instKeys[0]] || '').toLowerCase();
          if (!val.includes((filters.instance || '').toLowerCase())) return false;
        }
      }

      if (filters.role && filters.role !== 'all') {
        const roleKeys = Object.keys(r).filter((k) => k.includes('role'));
        if (roleKeys.length) {
          const val = (r[roleKeys[0]] || '').toLowerCase();
          if (!val.includes((filters.role || '').toLowerCase())) return false;
        }
      }

      if (filters.stage && filters.stage !== 'all') {
        const stageKeys = Object.keys(r).filter((k) => k.includes('stage'));
        if (stageKeys.length) {
          const val = (r[stageKeys[0]] || '').toLowerCase();
          if (!val.includes((filters.stage || '').toLowerCase())) return false;
        }
      }

      return true;
    });

    // Sorting simple alphabetical by a chosen column or fallback to first column
    if (filters.sort && filters.sort !== 'newest') {
      const sortKey = Object.keys(rows[0] || {})[0] || '';
      filtered.sort((a, b) => {
        const av = (a[sortKey] || '').toLowerCase();
        const bv = (b[sortKey] || '').toLowerCase();
        return av.localeCompare(bv, undefined, { numeric: true });
      });
      if (filters.sort === 'oldest') filtered.reverse();
    }

    const totalRows = filtered.length;
    const pageSize = filters.pageSize || 8;
    const totalPages = Math.max(1, Math.ceil(totalRows / pageSize));
    const page = Math.min(Math.max(filters.page || 1, 1), totalPages);
    const start = (page - 1) * pageSize;
    const pageRows = filtered.slice(start, start + pageSize);

    // Build table HTML string
    const table = document.createElement('table');
    const thead = document.createElement('thead');
    const trh = document.createElement('tr');
    parsed.headers.forEach((h) => {
      const th = document.createElement('th');
      th.textContent = h;
      trh.appendChild(th);
    });
    thead.appendChild(trh);
    table.appendChild(thead);

    const tbody = document.createElement('tbody');
    if (pageRows.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = Math.max(parsed.headers.length, 1);
      td.textContent = 'No rows match the current filters.';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      pageRows.forEach((r) => {
        const tr = document.createElement('tr');
        parsed.headers.forEach((h) => {
          const key = (h || '').toLowerCase();
          const td = document.createElement('td');
          td.textContent = r[key] || '';
          tr.appendChild(td);
        });
        tbody.appendChild(tr);
      });
    }
    table.appendChild(tbody);

    return {
      html: table.outerHTML,
      totalRows,
      totalPages,
      visibleRows: pageRows.length,
      page
    };
  }

  // Open a dedicated 'View All' detailed page for the given type
  openViewAll(type: 'recent' | 'instances' | 'queue'): void {
    if (type === 'recent') {
      this.activeSection = 'recent';
      this.viewAllType = null;
      this.recentExpandedFilters.page = 1;
      this.syncRecentJobsViews();
      return;
    }

  }

  resetViewAllFilters(): void {
    if (!this.viewAllFilters) return;
    this.viewAllFilters.multiSelect = [];
    this.viewAllFilters.search = '';
    this.viewAllFilters.sort = 'newest';
    this.viewAllFilters.from = '';
    this.viewAllFilters.to = '';
    this.viewAllFilters.page = 1;
    this.viewAllFilters.pageSize = 20;
  }

  refreshViewAll(): void {
    // re-parse the data from current source fragments and re-render
    this.recentJobsData = this.parseTableToObjects(this.recentJobsSourceHtml || this.recentJobsHtml);
    this.instancesData = this.parseTableToObjects(this.instancesSourceHtml || this.instancesHtml);
    this.queueData = this.parseTableToObjects(this.queueDepthHtml || this.queueHealthHtml);
    this.stageData = this.parseTableToObjects(this.stageTimingHtml);
    this.syncRecentJobsViews();
  }

  exportViewAllCsv(): void {
    const parsed = this.viewAllType === 'recent' ? this.recentJobsData : this.viewAllType === 'instances' ? this.instancesData : this.viewAllType === 'queue' ? this.queueData : this.stageData;
    if (!parsed) return;

    const rows = parsed.rows;
    const headers = parsed.headers;
    const csv = [headers.join(',')].concat(rows.map(r => headers.map(h => '"' + ((r[(h || '').toLowerCase()] || '').replace(/"/g, '""')) + '"').join(','))).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${this.viewAllType || 'export'}-export.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private injectHeadAssets(parsedDocument: Document): void {
    const styleNodes = parsedDocument.head.querySelectorAll('style, link[rel="stylesheet"]');

    styleNodes.forEach((node) => {
      const clone = node.cloneNode(true) as HTMLElement;
      clone.setAttribute('data-dashboard-html-asset', this.assetMarker);
      this.document.head.appendChild(clone);
    });
  }

  private removeInjectedAssets(): void {
    this.document.head
      .querySelectorAll(`[data-dashboard-html-asset="${this.assetMarker}"]`)
      .forEach((node) => node.remove());
  }

  private injectThemeOverrides(): void {
    if (this.document.head.querySelector(`[data-dashboard-theme="${this.themeMarker}"]`)) {
      return;
    }

    const style = this.document.createElement('style');
    style.setAttribute('data-dashboard-theme', this.themeMarker);
    style.textContent = `
      body.${this.themeMarker} {
        background: #eef3f9 !important;
        color: #102033 !important;
      }

      body.${this.themeMarker} .dashboard-page,
      body.${this.themeMarker} .dashboard-html,
      body.${this.themeMarker} .header-area,
      body.${this.themeMarker} .page {
        background: transparent !important;
        color: #102033 !important;
      }

      body.${this.themeMarker} .header,
      body.${this.themeMarker} .panel,
      body.${this.themeMarker} .card,
      body.${this.themeMarker} .filter-panel {
        background: #ffffff !important;
        border-color: #d8e3f0 !important;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.05) !important;
        color: #102033 !important;
      }

      body.${this.themeMarker} h1,
      body.${this.themeMarker} h2,
      body.${this.themeMarker} h3,
      body.${this.themeMarker} th {
        color: #102033 !important;
      }

      body.${this.themeMarker} p,
      body.${this.themeMarker} td,
      body.${this.themeMarker} span,
      body.${this.themeMarker} div,
      body.${this.themeMarker} label {
        color: #31435f !important;
      }

      body.${this.themeMarker} table {
        background: #ffffff !important;
        border-collapse: separate !important;
        border-spacing: 0 !important;
        overflow: hidden !important;
        border-radius: 16px !important;
      }

      body.${this.themeMarker} tr:hover td {
        background: #f7faff !important;
        color: #102033 !important;
      }

      body.${this.themeMarker} tbody tr:hover {
        background: #f7faff !important;
      }

      body.${this.themeMarker} th {
        background: #f5f8fd !important;
        border-color: #dbe4ef !important;
        color: #5b6b84 !important;
        font-size: 0.76rem !important;
        letter-spacing: 0.08em !important;
        text-transform: uppercase !important;
      }

      body.${this.themeMarker} td,
      body.${this.themeMarker} th {
        border-color: #e2e8f2 !important;
      }

      body.${this.themeMarker} .filters,
      body.${this.themeMarker} .header-sub,
      body.${this.themeMarker} .card-lbl,
      body.${this.themeMarker} .param-note,
      body.${this.themeMarker} .empty,
      body.${this.themeMarker} .window-suffix,
      body.${this.themeMarker} .filter-card__hint,
      body.${this.themeMarker} .filter-subtitle,
      body.${this.themeMarker} .filter-status__label {
        color: #5f6f87 !important;
      }

      body.${this.themeMarker} .billing-summary {
        background: #f7fafc !important;
        border: 1px solid #e2e8f0 !important;
        color: #5f6f87 !important;
        box-shadow: none !important;
        border-radius: 10px !important;
      }

      body.${this.themeMarker} .chart-wrap {
        background: #ffffff !important;
        border: 1px solid #e5ebf3 !important;
        border-radius: 18px !important;
        padding: 1rem !important;
        box-shadow: 0 8px 18px rgba(15, 23, 42, 0.035) !important;
      }

      body.${this.themeMarker} .card,
      body.${this.themeMarker} .panel {
        border-radius: 18px !important;
      }

      body.${this.themeMarker} .card-val {
        color: #0f172a !important;
        font-weight: 800 !important;
        letter-spacing: -0.03em !important;
      }

      body.${this.themeMarker} .card-lbl {
        color: #63738a !important;
        font-size: 0.78rem !important;
        letter-spacing: 0.08em !important;
        text-transform: uppercase !important;
      }

      body.${this.themeMarker} .card:hover,
      body.${this.themeMarker} .panel:hover {
        box-shadow: 0 14px 28px rgba(15, 23, 42, 0.06) !important;
      }

      body.${this.themeMarker} .tbl-wrap {
        background: #ffffff !important;
        border: 1px solid #e5ebf3 !important;
        border-radius: 16px !important;
        overflow: hidden !important;
      }

      body.${this.themeMarker} tbody tr:nth-child(even) td {
        background: #fbfdff !important;
      }

      body.${this.themeMarker} .empty {
        color: #7a8797 !important;
        font-style: normal !important;
        padding: 1.2rem 0 !important;
      }

      body.${this.themeMarker} .filter-btn,
      body.${this.themeMarker} .action-btn,
      body.${this.themeMarker} .tab-btn {
        background: #ffffff !important;
        color: #31435f !important;
        border-color: #d5deea !important;
      }

      body.${this.themeMarker} .filter-btn.active,
      body.${this.themeMarker} .action-btn.primary,
      body.${this.themeMarker} .tab-btn.active {
        background: #eaf1ff !important;
        color: #1d4fdc !important;
        border-color: #cddafa !important;
        box-shadow: 0 8px 18px rgba(29, 79, 220, 0.12) !important;
      }

      body.${this.themeMarker} input,
      body.${this.themeMarker} select,
      body.${this.themeMarker} textarea {
        background: #ffffff !important;
        color: #102033 !important;
        border-color: #cdd8e6 !important;
      }

      body.${this.themeMarker} .filters {
        background: #f7faff !important;
        border-bottom-color: #e1e8f3 !important;
      }

      body.${this.themeMarker} .tabs-nav {
        gap: 0.65rem !important;
      }

      body.${this.themeMarker} .tab-btn {
        border-radius: 999px !important;
      }

      body.${this.themeMarker} .badge-success { background: #e7f8ee !important; color: #11683a !important; }
      body.${this.themeMarker} .badge-warning { background: #fff4e6 !important; color: #9a5a00 !important; }
      body.${this.themeMarker} .badge-error { background: #ffe8e8 !important; color: #b42318 !important; }
      body.${this.themeMarker} .badge-info { background: #e6f0ff !important; color: #1d4fdc !important; }

      /* Organization dropdown light theme overrides */
      body.${this.themeMarker} .org-multiselect__trigger {
        background: #ffffff !important;
        color: #102033 !important;
        border-color: #cdd8e6 !important;
      }

      body.${this.themeMarker} .org-multiselect__trigger:hover {
        background: #f8fafc !important;
        border-color: #cbd5e1 !important;
      }

      body.${this.themeMarker} .org-multiselect__label {
        color: #64748b !important;
      }

      body.${this.themeMarker} .org-multiselect__label--active {
        color: #0f172a !important;
      }

      body.${this.themeMarker} .org-multiselect__chevron {
        color: #64748b !important;
      }

      body.${this.themeMarker} .org-multiselect__dropdown {
        background: #ffffff !important;
        border-color: #dbe4ef !important;
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.08) !important;
      }

      body.${this.themeMarker} .org-multiselect__search-wrap {
        background: #f5f8fd !important;
        border-bottom-color: #e2e8f2 !important;
      }

      body.${this.themeMarker} .org-multiselect__search {
        background: #ffffff !important;
        color: #102033 !important;
        border-color: #cdd8e6 !important;
      }

      body.${this.themeMarker} .org-multiselect__divider,
      body.${this.themeMarker} .org-multiselect__separator {
        background-color: #e2e8f2 !important;
      }

      body.${this.themeMarker} .org-multiselect__item {
        color: #31435f !important;
      }

      body.${this.themeMarker} .org-multiselect__item:hover,
      body.${this.themeMarker} .org-multiselect__item:focus {
        background-color: #f5f8fd !important;
      }

      body.${this.themeMarker} .org-multiselect__item-text {
        color: #31435f !important;
      }

      body.${this.themeMarker} .org-checkbox {
        border-color: #cbd5e1 !important;
        background: #ffffff !important;
      }

      body.${this.themeMarker} .org-checkbox--checked {
        border-color: #1d4fdc !important;
        background-color: #1d4fdc !important;
      }

      body.${this.themeMarker} .org-multiselect__footer {
        background: #f5f8fd !important;
        border-top-color: #e2e8f2 !important;
        color: #5f6f87 !important;
      }
    `;

    this.document.head.appendChild(style);
  }

  private removeThemeOverrides(): void {
    this.document.head
      .querySelectorAll(`[data-dashboard-theme="${this.themeMarker}"]`)
      .forEach((node) => node.remove());
  }

  private restoreDocumentState(): void {
    this.removeInjectedAssets();
    this.removeThemeOverrides();
    this.document.body.className = this.originalBodyClassName;
    this.document.title = this.originalTitle;
  }
}
