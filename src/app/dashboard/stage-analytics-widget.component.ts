import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';

interface StageAnalyticsDataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}

interface StageColumnDef {
  key: string;
  label: string;
  aliases: string[];
}

interface StageCompactFilters {
  jobId: string;
  total: string;
  pagesOk: string;
  search: string;
}

interface StageExpandedFilters {
  stage: string;
  jobId: string;
  total: string;
  pagesOk: string;
  search: string;
  sortField: string;
  sortDirection: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

interface StageViewRow {
  values: Record<string, string>;
}

@Component({
  selector: 'app-stage-analytics-widget',
  templateUrl: './stage-analytics-widget.component.html',
  styleUrls: ['./stage-analytics-widget.component.css']
})
export class StageAnalyticsWidgetComponent implements OnChanges {
  @Input() data: StageAnalyticsDataset | null = null;

  readonly compactColumns: StageColumnDef[] = [
    { key: 'jobId', label: 'JOB ID', aliases: ['job id', 'jobid', 'job'] },
    { key: 'split', label: 'SPLIT', aliases: ['split', 'split time', 'splittime'] },
    { key: 's3Upload', label: 'S3 UPLOAD', aliases: ['s3 upload', 's3', 'upload', 's3upload', 's3uploadtime', 's3 upload time'] },
    { key: 'queuePush', label: 'QUEUE PUSH', aliases: ['queue push', 'queue', 'queuepush', 'queuepushtime', 'queue push time'] },
    { key: 'apiCall', label: 'API CALL', aliases: ['api call', 'api', 'apicall', 'apicalltime', 'api call time'] },
    { key: 'download', label: 'DOWNLOAD', aliases: ['download', 'dl', 'downloadtime', 'download time'] },
    { key: 'pngConv', label: 'PNG CONV.', aliases: ['png conv.', 'png conv', 'png conversion', 'png', 'png conversion time'] },
    { key: 'ocr', label: 'OCR', aliases: ['ocr', 'ocr time', 'ocr ms', 'ocr elapsed'] },
    { key: 'textToPdf', label: 'TEXT→PDF', aliases: ['text→pdf', 'text to pdf', 'text-to-pdf', 'text pdf'] },
    { key: 'pdfMerge', label: 'PDF MERGE', aliases: ['pdf merge', 'merge', 'pdf merge time'] },
    { key: 'dbWrites', label: 'DB WRITES', aliases: ['db writes', 'db', 'dbwrites', 'dbwritestime', 'db writes time'] },
    { key: 'slowest', label: 'SLOWEST', aliases: ['slowest', 'slowest stage', 'sloweststage'] },
    { key: 'total', label: 'TOTAL', aliases: ['total', 'total time', 'runtime', 'overall time'] },
    { key: 'pagesOk', label: 'PAGES OK', aliases: ['pages ok', 'pages completed', 'pages complete', 'pages done', 'ok pages'] }
  ];

  readonly expandedColumns: StageColumnDef[] = [...this.compactColumns];
  readonly expandedSortColumns: StageColumnDef[] = [
    { key: 'stage', label: 'STAGE', aliases: ['stage', 'stage name'] },
    ...this.compactColumns
  ];

  compactDraft: StageCompactFilters = {
    jobId: 'all',
    total: 'all',
    pagesOk: 'all',
    search: ''
  };

  private compactApplied: StageCompactFilters = {
    jobId: 'all',
    total: 'all',
    pagesOk: 'all',
    search: ''
  };

  compactRows: StageViewRow[] = [];
  compactTotalRows = 0;
  compactTotalPages = 1;
  compactPage = 1;
  compactPageSize = 5;
  compactSummary = 'Showing 0 to 0 of 0 rows';
  compactJobIds: string[] = [];
  compactTotals: string[] = [];
  compactPagesOk: string[] = [];

  expandedOpen = false;
  expandedFilters: StageExpandedFilters = {
    stage: 'all',
    jobId: '',
    total: '',
    pagesOk: '',
    search: '',
    sortField: 'total',
    sortDirection: 'desc',
    page: 1,
    pageSize: 10
  };

  expandedRows: StageViewRow[] = [];
  expandedTotalRows = 0;
  expandedTotalPages = 1;
  expandedSummary = 'Showing 0 to 0 of 0 rows';
  expandedStageValues: string[] = [];

  private normalizedRows: Record<string, string>[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data']) {
      // eslint-disable-next-line no-console
      console.log('Stage Analytics widget input changed', { hasData: !!this.data, rows: this.data?.rows?.length || 0 });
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

  applyExpandedFilters(): void {
    this.expandedFilters.page = 1;
    this.syncViews();
  }

  resetExpandedFilters(): void {
    this.expandedFilters = {
      stage: 'all',
      jobId: '',
      total: '',
      pagesOk: '',
      search: '',
      sortField: 'total',
      sortDirection: 'desc',
      page: 1,
      pageSize: 10
    };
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
          this.expandedColumns
            .map((column) => `"${(this.pickValue(row, column.aliases) || '').replace(/"/g, '""')}"`)
            .join(',')
        )
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'stage-analytics.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  trackByKey(index: number, row: StageViewRow): string {
    return row.values['jobId'] || `${index}`;
  }

  private syncDataset(): void {
    this.normalizedRows = this.normalizeDataset(this.data?.rows || []);
    // eslint-disable-next-line no-console
    console.log('Stage Analytics normalized rows count:', this.normalizedRows.length);
    this.compactJobIds = this.collectOptions(['job id', 'jobid', 'job']);
    this.compactTotals = this.collectOptions(['total', 'total time', 'runtime', 'overall time']);
    this.compactPagesOk = this.collectOptions(['pages ok', 'pages completed', 'pages complete', 'pages done', 'ok pages']);
    this.expandedStageValues = this.collectOptions(['stage', 'stage name']);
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
    this.expandedRows = pageRows.map((row) => this.mapRow(row));
    this.expandedSummary = filtered.length
      ? `Showing ${startIndex + 1} to ${Math.min(startIndex + pageRows.length, filtered.length)} of ${filtered.length} rows`
      : 'Showing 0 to 0 of 0 rows';
  }

  private getCompactFilteredRows(): Record<string, string>[] {
    return this.normalizedRows.filter((row) => {
      const jobId = this.pickValue(row, ['job id', 'jobid', 'job']) ?? '';
      const total = this.pickValue(row, ['total', 'total time', 'runtime', 'overall time']) ?? '';
      const pagesOk = this.pickValue(row, ['pages ok', 'pages completed', 'pages complete', 'pages done', 'ok pages']) ?? '';
      const ocr = this.pickValue(row, ['ocr', 'ocr time', 'ocr ms', 'ocr elapsed']) ?? '';

      if (this.compactApplied.jobId !== 'all' && jobId.toLowerCase() !== this.compactApplied.jobId.toLowerCase()) {
        return false;
      }

      if (this.compactApplied.total !== 'all' && total.toLowerCase() !== this.compactApplied.total.toLowerCase()) {
        return false;
      }

      if (this.compactApplied.pagesOk !== 'all' && pagesOk.toLowerCase() !== this.compactApplied.pagesOk.toLowerCase()) {
        return false;
      }

      const search = this.compactApplied.search.trim().toLowerCase();
      if (!search) {
        return true;
      }

      return `${jobId} ${ocr} ${total}`.toLowerCase().includes(search);
    });
  }

  private getExpandedFilteredRows(): Record<string, string>[] {
    const rows = this.normalizedRows.filter((row) => {
      const stage = this.pickValue(row, ['stage', 'stage name']) ?? '';
      const jobId = this.pickValue(row, ['job id', 'jobid', 'job']) ?? '';
      const total = this.pickValue(row, ['total', 'total time', 'runtime', 'overall time']) ?? '';
      const pagesOk = this.pickValue(row, ['pages ok', 'pages completed', 'pages complete', 'pages done', 'ok pages']) ?? '';

      return this.matches(stage, this.expandedFilters.stage)
        && this.matches(jobId, this.expandedFilters.jobId)
        && this.matches(total, this.expandedFilters.total)
        && this.matches(pagesOk, this.expandedFilters.pagesOk)
        && this.matches(`${stage} ${jobId} ${total} ${pagesOk} ${this.rowText(row)}`, this.expandedFilters.search);
    });

    const sortColumn = this.expandedSortColumns.find((column) => column.key === this.expandedFilters.sortField) || this.expandedSortColumns[0];
    rows.sort((left, right) => {
      const leftValue = this.pickValue(left, sortColumn.aliases) ?? '';
      const rightValue = this.pickValue(right, sortColumn.aliases) ?? '';
      const comparison = leftValue.localeCompare(rightValue, undefined, { numeric: true, sensitivity: 'base' });
      return this.expandedFilters.sortDirection === 'asc' ? comparison : -comparison;
    });

    return rows;
  }

  private mapRow(row: Record<string, string>): StageViewRow {
    const values: Record<string, string> = {};
    console.log('Stage Analytics Widget Row:', row);
    this.compactColumns.forEach((column) => {
      values[column.key] = this.pickValue(row, column.aliases) ?? '—';
    });
    return { values };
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

  private pickValue(row: any, aliases: string[]): string | undefined {
    const normalizedAliases = aliases.map((alias) => this.normalizeKey(alias));
    
    for (const alias of normalizedAliases) {
      if (row[alias] !== undefined && row[alias] !== '') return String(row[alias]);
    }
    
    // Check nested objects
    for (const nestedKey of ['timings', 'metrics', 'breakdown', 'stages']) {
      let nestedObj: any = null;
      if (row[nestedKey]) {
        if (typeof row[nestedKey] === 'object') {
          nestedObj = row[nestedKey];
        } else if (typeof row[nestedKey] === 'string' && row[nestedKey].startsWith('{')) {
          try {
            nestedObj = JSON.parse(row[nestedKey]);
          } catch(e) {}
        }
      }
      
      if (nestedObj) {
        // Direct property check
        for (const rawAlias of aliases) {
          if (nestedObj[rawAlias] !== undefined && nestedObj[rawAlias] !== '') return String(nestedObj[rawAlias]);
        }
        for (const alias of normalizedAliases) {
          if (nestedObj[alias] !== undefined && nestedObj[alias] !== '') return String(nestedObj[alias]);
        }
        // Substring check
        for (const [k, v] of Object.entries(nestedObj)) {
          if (normalizedAliases.some((a) => k.toLowerCase().includes(a) || a.includes(k.toLowerCase()))) {
            if (v !== undefined && v !== '') return String(v);
          }
        }
      }
    }

    for (const [key, value] of Object.entries(row)) {
      if (normalizedAliases.some((alias) => key.includes(alias) || alias.includes(key))) {
        if (value !== undefined && value !== '') {
          return String(value);
        }
      }
    }

    return undefined;
  }

  private collectOptions(aliases: string[]): string[] {
    const seen = new Set<string>();
    this.normalizedRows.forEach((row) => {
      const value = this.pickValue(row, aliases);
      if (value) {
        seen.add(value);
      }
    });

    return Array.from(seen).sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));
  }

  private normalizeKey(value: string): string {
    return (value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  private matches(value: string, filterValue: string): boolean {
    if (!filterValue.trim() || filterValue === 'all') {
      return true;
    }
    return value.toLowerCase().includes(filterValue.trim().toLowerCase());
  }

  private rowText(row: Record<string, string>): string {
    return Object.values(row).join(' ');
  }
}