import { DatePipe } from '@angular/common';
import { Component, Input, OnChanges, SimpleChanges, HostListener } from '@angular/core';

interface RecentJobsDataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}

interface RecentJobColumnDef {
  key: string;
  label: string;
  aliases: string[];
  kind?: 'text' | 'date';
  fallback?: string;
}

interface RecentJobsDraftFilters {
  fileId: string;
  pages: string;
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
  server: string;
  organizationIds: string[];
  sortField: string;
  sortDirection: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

interface RecentJobViewRow {
  values: Record<string, string>;
}

@Component({
  selector: 'app-recent-jobs-widget',
  templateUrl: './recent-jobs-widget.component.html',
  styleUrls: ['./recent-jobs-widget.component.css']
})
export class RecentJobsWidgetComponent implements OnChanges {
  @Input() data: RecentJobsDataset | null = null;

  private readonly datePipe = new DatePipe('en-US');

  readonly compactColumns: RecentJobColumnDef[] = [
    { key: 'jobId', label: 'JOB ID', aliases: ['job id', 'jobid', 'job'] },
    { key: 'fileId', label: 'FILE ID', aliases: ['file id', 'fileid', 'file'] },
    { key: 'pages', label: 'PAGES', aliases: ['pages', 'page count'] },
    {
      key: 'startDate',
      label: 'START DATE',
      kind: 'date',
      fallback: 'N/A',
      aliases: ['start date', 'startdate', 'start_date', 'started at', 'startedat', 'started_at', 'created at', 'createdat', 'created_at', 'start time', 'starttime', 'start_time']
    },
    {
      key: 'endDate',
      label: 'END DATE',
      kind: 'date',
      fallback: 'In Progress',
      aliases: ['end date', 'enddate', 'end_date', 'completed at', 'completedat', 'completed_at', 'finished at', 'finishedat', 'finished_at', 'end time', 'endtime', 'end_time']
    },
    { key: 'size', label: 'SIZE', aliases: ['size', 'file size'] },
    { key: 'dpi', label: 'DPI', aliases: ['dpi'] },
    { key: 'queueWait', label: 'QUEUE WAIT', aliases: ['queue wait', 'p95 queue wait', 'wait time'] },
    { key: 'totalTime', label: 'TOTAL TIME', aliases: ['total time', 'p95 proc time', 'processing time'] },
    { key: 'ocrConfidence', label: 'OCR CONF.', aliases: ['ocr conf.', 'ocr confidence', 'confidence'] },
    { key: 'handledBy', label: 'HANDLED BY', aliases: ['handled by', 'instance', 'role'] },
    { key: 'retries', label: 'RETRIES', aliases: ['retries'] },
    { key: 'server', label: 'SERVER', aliases: ['server', 'host'] },
    { key: 'fileLink', label: 'FILE LINK', aliases: ['file link', 'file_link', 'link', 'url'] },
    { key: 'user', label: 'USER', aliases: ['user', 'username'] },
    { key: 'organization', label: 'ORGANIZATION', aliases: ['organization', 'org'] }
  ];

  readonly expandedColumns: RecentJobColumnDef[] = [...this.compactColumns];

  compactDraft: RecentJobsDraftFilters = {
    fileId: 'all',
    pages: 'all',
    search: ''
  };

  private compactApplied: RecentJobsDraftFilters = {
    fileId: 'all',
    pages: 'all',
    search: ''
  };

  compactRows: RecentJobViewRow[] = [];
  compactFileIds: string[] = [];
  compactTotalRows = 0;
  compactTotalPages = 1;
  compactPage = 1;
  compactPageSize = 5;
  compactSummary = 'Showing 0 to 0 of 0 rows';

  expandedOpen = false;
  expandedFilters: RecentJobsExpandedFilters = {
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
    server: '',
    organizationIds: [],
    sortField: 'jobId',
    sortDirection: 'desc',
    page: 1,
    pageSize: 10
  };

  expandedRows: RecentJobViewRow[] = [];
  expandedTotalRows = 0;
  expandedTotalPages = 1;
  expandedSummary = 'Showing 0 to 0 of 0 rows';

  serverOptions: string[] = [];
  organizationOptions: string[] = [];
  expandedOrgDropdownOpen = false;
  expandedOrgSearch = '';

  private normalizedRows: Record<string, string>[] = [];
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.org-multiselect')) {
      this.expandedOrgDropdownOpen = false;
    }
  }

  @HostListener('document:keydown', ['$event'])
  onDocumentKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      this.expandedOrgDropdownOpen = false;
    }
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data']) {
      this.syncDataset();
    }
  }

  openExpanded(): void {
    this.expandedOpen = true;
    this.applyExpandedFilters();
  }

  closeExpanded(): void {
    this.expandedOpen = false;
  }

  applyCompactFilters(): void {
    this.compactApplied = { ...this.compactDraft };
    this.compactPage = 1;
    this.syncViews();
  }

  resetCompactFilters(): void {
    this.compactDraft = {
      fileId: 'all',
      pages: 'all',
      search: ''
    };
    this.applyCompactFilters();
  }

  applyExpandedFilters(): void {
    this.expandedFilters.page = 1;
    this.expandedOrgDropdownOpen = false;
    this.syncViews();
  }

  resetExpandedFilters(): void {
    this.expandedFilters = {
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
      server: '',
      organizationIds: [],
      sortField: 'jobId',
      sortDirection: 'desc',
      page: 1,
      pageSize: 10
    };
    this.expandedOrgSearch = '';
    this.expandedOrgDropdownOpen = false;
    this.syncViews();
  }

  compactPrevPage(): void {
    if (this.compactPage <= 1) {
      return;
    }
    this.compactPage -= 1;
    this.syncViews();
  }

  compactNextPage(): void {
    if (this.compactPage >= this.compactTotalPages) {
      return;
    }
    this.compactPage += 1;
    this.syncViews();
  }

  compactPageSizeChange(): void {
    this.compactPage = 1;
    this.syncViews();
  }

  expandedPrevPage(): void {
    if (this.expandedFilters.page <= 1) {
      return;
    }
    this.expandedFilters.page -= 1;
    this.syncViews();
  }

  expandedNextPage(): void {
    if (this.expandedFilters.page >= this.expandedTotalPages) {
      return;
    }
    this.expandedFilters.page += 1;
    this.syncViews();
  }

  expandedPageSizeChange(): void {
    this.expandedFilters.page = 1;
    this.syncViews();
  }

  exportExpandedCsv(): void {
    const rows = this.getExpandedFilteredRows();
    const headers = this.expandedColumns.map((column) => column.label);
    const csv = [headers.join(',')]
      .concat(
        rows.map((row) =>
          this.expandedColumns.map((column) => `"${(row.values[column.key] || '').replace(/"/g, '""')}"`).join(',')
        )
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'recent-jobs.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  trackByKey(_: number, row: RecentJobViewRow): string {
    return row.values['jobId'] || row.values['fileId'] || '';
  }

  private syncDataset(): void {
    this.normalizedRows = this.normalizeDataset(this.data?.rows || []);
    this.normalizedRows.forEach((row) => {
      // eslint-disable-next-line no-console
      console.log('Job Dates', {
        jobId: this.pickValue(row, ['job id', 'jobid', 'job']),
        startDate: this.pickValue(row, ['start date', 'startdate', 'start_date', 'started at', 'startedat', 'started_at', 'created at', 'createdat', 'created_at', 'start time', 'starttime', 'start_time']),
        endDate: this.pickValue(row, ['end date', 'enddate', 'end_date', 'completed at', 'completedat', 'completed_at', 'finished at', 'finishedat', 'finished_at', 'end time', 'endtime', 'end_time'])
      });
    });
    this.compactFileIds = Array.from(
      new Set(this.normalizedRows.map((row) => this.pickValue(row, ['file id', 'fileid', 'file'])).filter(Boolean))
    ).sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));
    this.serverOptions = Array.from(
      new Set(this.normalizedRows.map((row) => this.pickValue(row, ['server', 'host'])).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    this.organizationOptions = Array.from(
      new Set(this.normalizedRows.map((row) => this.pickValue(row, ['organization', 'org'])).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    this.syncViews();
  }

  private syncViews(): void {
    this.syncCompactView();
    this.syncExpandedView();
  }

  private syncCompactView(): void {
    const filtered = this.getCompactFilteredRows();
    this.compactTotalRows = filtered.length;
    this.compactTotalPages = Math.max(1, Math.ceil(filtered.length / this.compactPageSize));
    this.compactPage = Math.min(Math.max(this.compactPage, 1), this.compactTotalPages);
    const startIndex = (this.compactPage - 1) * this.compactPageSize;
    const pageRows = filtered.slice(startIndex, startIndex + this.compactPageSize);
    this.compactRows = pageRows.map((row) => this.mapRow(row));
    this.compactSummary = filtered.length
      ? `Showing ${startIndex + 1} to ${Math.min(startIndex + pageRows.length, filtered.length)} of ${filtered.length} rows`
      : 'Showing 0 to 0 of 0 rows';
  }

  private syncExpandedView(): void {
    const filtered = this.getExpandedFilteredRows();
    this.expandedTotalRows = filtered.length;
    this.expandedTotalPages = Math.max(1, Math.ceil(filtered.length / this.expandedFilters.pageSize));
    this.expandedFilters.page = Math.min(Math.max(this.expandedFilters.page, 1), this.expandedTotalPages);
    const startIndex = (this.expandedFilters.page - 1) * this.expandedFilters.pageSize;
    const pageRows = filtered.slice(startIndex, startIndex + this.expandedFilters.pageSize);
    this.expandedRows = pageRows;
    this.expandedSummary = filtered.length
      ? `Showing ${startIndex + 1} to ${Math.min(startIndex + pageRows.length, filtered.length)} of ${filtered.length} rows`
      : 'Showing 0 to 0 of 0 rows';
  }

  private getCompactFilteredRows(): Record<string, string>[] {
    return this.normalizedRows.filter((row) => {
      const fileId = this.pickValue(row, ['file id', 'fileid', 'file']);
      const jobId = this.pickValue(row, ['job id', 'jobid', 'job']);
      const pages = this.parsePages(this.pickValue(row, ['pages', 'page count']));

      if (this.compactApplied.fileId !== 'all' && fileId.toLowerCase() !== this.compactApplied.fileId.toLowerCase()) {
        return false;
      }

      if (this.compactApplied.pages !== 'all') {
        if (this.compactApplied.pages === '1' && pages !== 1) return false;
        if (this.compactApplied.pages === '2' && pages !== 2) return false;
        if (this.compactApplied.pages === '3plus' && pages < 3) return false;
      }

      const search = this.compactApplied.search.trim().toLowerCase();
      if (search && !`${jobId} ${fileId}`.toLowerCase().includes(search)) {
        return false;
      }

      return true;
    });
  }

  private getExpandedFilteredRows(): RecentJobViewRow[] {
    const rows = this.normalizedRows.filter((row) => {
      const jobId = this.pickValue(row, ['job id', 'jobid', 'job']);
      const fileId = this.pickValue(row, ['file id', 'fileid', 'file']);
      const pages = this.pickValue(row, ['pages', 'page count']);
      const size = this.pickValue(row, ['size', 'file size']);
      const dpi = this.pickValue(row, ['dpi']);
      const queueWait = this.pickValue(row, ['queue wait', 'p95 queue wait', 'wait time']);
      const totalTime = this.pickValue(row, ['total time', 'p95 proc time', 'processing time']);
      const ocrConfidence = this.pickValue(row, ['ocr conf.', 'ocr confidence', 'confidence']);
      const handledBy = this.pickValue(row, ['handled by', 'instance', 'role']);
      const retries = this.pickValue(row, ['retries']);
      const server = this.pickValue(row, ['server', 'host']);
      const organization = this.pickValue(row, ['organization', 'org']);

      const orgFilter = this.expandedFilters.organizationIds;
      const orgMatch = orgFilter.length === 0
        ? true
        : orgFilter.some(id => id.toLowerCase() === organization.toLowerCase());

      return this.matches(jobId, this.expandedFilters.jobId)
        && this.matches(fileId, this.expandedFilters.fileId)
        && this.matches(pages, this.expandedFilters.pages)
        && this.matches(size, this.expandedFilters.size)
        && this.matches(dpi, this.expandedFilters.dpi)
        && this.matches(queueWait, this.expandedFilters.queueWait)
        && this.matches(totalTime, this.expandedFilters.totalTime)
        && this.matches(ocrConfidence, this.expandedFilters.ocrConfidence)
        && this.matches(handledBy, this.expandedFilters.handledBy)
        && this.matches(retries, this.expandedFilters.retries)
        && this.matches(server, this.expandedFilters.server)
        && orgMatch;
    });

    const sortKey = this.expandedFilters.sortField;
    const sortDirection = this.expandedFilters.sortDirection;
    rows.sort((left, right) => {
      const leftValue = this.pickValue(left, this.aliasesForKey(sortKey));
      const rightValue = this.pickValue(right, this.aliasesForKey(sortKey));
      const comparison = leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
      return sortDirection === 'asc' ? comparison : -comparison;
    });

    return rows.map((row) => this.mapRow(row));
  }

  private mapRow(row: Record<string, string>): RecentJobViewRow {
    const values: Record<string, string> = {};
    this.compactColumns.forEach((column) => {
      const rawValue = this.pickValue(row, column.aliases);
      values[column.key] = column.kind === 'date' ? this.formatDateValue(rawValue, column.fallback || '') : rawValue;
    });
    return { values };
  }

  private formatDateValue(value: string, fallback: string): string {
    const raw = (value || '').trim();
    if (!raw) {
      return fallback;
    }

    const parsedDate = new Date(raw.includes('T') ? raw : raw.replace(' ', 'T'));
    if (Number.isNaN(parsedDate.getTime())) {
      return fallback;
    }

    return this.datePipe.transform(parsedDate, 'dd MMM yyyy, hh:mm a') || fallback;
  }

  private normalizeDataset(rows: Array<{ [key: string]: string }>): Record<string, string>[] {
    return rows.map((row) => {
      const normalized: Record<string, string> = {};
      Object.entries(row).forEach(([key, value]) => {
        normalized[this.normalizeKey(key)] = String(value || '').trim();
      });
      return normalized;
    });
  }

  private pickValue(row: Record<string, string>, aliases: string[]): string {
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

  private matches(value: string, filterValue: string): boolean {
    if (!filterValue.trim()) {
      return true;
    }
    return value.toLowerCase().includes(filterValue.trim().toLowerCase());
  }

  get filteredExpandedOrgOptions(): string[] {
    const s = this.expandedOrgSearch.trim().toLowerCase();
    return s ? this.organizationOptions.filter(o => o.toLowerCase().includes(s)) : this.organizationOptions;
  }

  get expandedOrgSelectAllState(): boolean {
    return this.organizationOptions.length > 0 &&
      this.organizationOptions.every(o => this.expandedFilters.organizationIds.includes(o));
  }

  get expandedOrgLabel(): string {
    const count = this.expandedFilters.organizationIds.length;
    if (count === 0) return 'All Organizations';
    if (count === 1) return this.expandedFilters.organizationIds[0];
    return `${count} Organizations Selected`;
  }

  toggleExpandedOrgDropdown(event: MouseEvent): void {
    event.stopPropagation();
    this.expandedOrgDropdownOpen = !this.expandedOrgDropdownOpen;
  }

  toggleExpandedOrgOption(org: string): void {
    const ids = this.expandedFilters.organizationIds;
    const idx = ids.indexOf(org);
    if (idx === -1) {
      this.expandedFilters.organizationIds = [...ids, org];
    } else {
      this.expandedFilters.organizationIds = ids.filter(o => o !== org);
    }
  }

  toggleExpandedOrgSelectAll(): void {
    if (this.expandedOrgSelectAllState) {
      this.expandedFilters.organizationIds = [];
    } else {
      this.expandedFilters.organizationIds = [...this.organizationOptions];
    }
  }

  isExpandedOrgSelected(org: string): boolean {
    return this.expandedFilters.organizationIds.includes(org);
  }

  private aliasesForKey(key: string): string[] {
    const found = this.compactColumns.find((column) => column.key === key);
    return found?.aliases || [key];
  }

  private parsePages(value: string): number {
    const numeric = Number((value || '').match(/\d+/)?.[0] || '0');
    return Number.isNaN(numeric) ? 0 : numeric;
  }
}
