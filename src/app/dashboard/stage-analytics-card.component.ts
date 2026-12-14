import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';

interface Dataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}

interface ColumnDef {
  key: string;
  label: string;
  aliases: string[];
}

@Component({
  selector: 'app-stage-analytics-card',
  templateUrl: './stage-analytics-card.component.html',
  styleUrls: ['./stage-analytics-card.component.css']
})
export class StageAnalyticsCardComponent implements OnChanges {
  @Input() data: Dataset | null = null;

  readonly columns: ColumnDef[] = [
    { key: 'jobId', label: 'JOB ID', aliases: ['job id', 'jobid', 'job'] },
    { key: 'split', label: 'SPLIT', aliases: ['split', 'split time', 'splittime'] },
    { key: 's3Upload', label: 'S3 UPLOAD', aliases: ['s3 upload', 's3', 'upload', 's3upload', 's3uploadtime', 's3 upload time'] },
    { key: 'queuePush', label: 'QUEUE PUSH', aliases: ['queue push', 'queue', 'queuepush', 'queuepushtime', 'queue push time'] },
    { key: 'apiCall', label: 'API CALL', aliases: ['api call', 'api', 'apicall', 'apicalltime', 'api call time'] },
    { key: 'download', label: 'DOWNLOAD', aliases: ['download', 'dl', 'downloadtime', 'download time'] },
    { key: 'pngConv', label: 'PNG CONV.', aliases: ['png conv', 'png_conv', 'pngconv', 'png conversion', 'png', 'png conversion time'] },
    { key: 'ocr', label: 'OCR', aliases: ['ocr', 'ocr value', 'ocr_val', 'ocr time', 'ocr ms', 'ocr elapsed'] },
    { key: 'textPdf', label: 'TEXT→PDF', aliases: ['text pdf', 'text->pdf', 'textpdf', 'text→pdf', 'text to pdf', 'text-to-pdf'] },
    { key: 'pdfMerge', label: 'PDF MERGE', aliases: ['pdf merge', 'pdfmerge', 'merge', 'pdf merge time'] },
    { key: 'dbWrites', label: 'DB WRITES', aliases: ['db writes', 'db', 'dbwrites', 'dbwritestime', 'db writes time'] },
    { key: 'slowest', label: 'SLOWEST', aliases: ['slowest', 'slowest stage', 'sloweststage'] },
    { key: 'total', label: 'TOTAL', aliases: ['total', 'total time', 'total_time', 'runtime', 'overall time'] },
    { key: 'pagesOk', label: 'PAGES OK', aliases: ['pages ok', 'pages_ok', 'pagesok', 'pages completed', 'pages complete', 'pages done', 'ok pages'] }
  ];

  // Draft filters (user-editable)
  draft = {
    jobId: 'all',
    total: 'all',
    pagesOk: 'all',
    search: ''
  };

  // Applied filters (used for view)
  applied = { ...this.draft };

  rows: Array<{ values: Record<string, string> }> = [];
  normalized: Record<string, string>[] = [];
  jobIds: string[] = [];
  pagesOkValues: string[] = [];

  // Pagination
  page = 1;
  pageSize = 5;
  totalRows = 0;
  totalPages = 1;
  summary = 'Showing 0 to 0 of 0 rows';

  expandedOpen = false;
  // Sorting
  sortField: string = 'jobId';
  sortDirection: 'asc' | 'desc' = 'desc';

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data']) {
      this.syncDataset();
    }
  }

  openExpanded(): void {
    this.expandedOpen = true;
  }

  closeExpanded(): void {
    this.expandedOpen = false;
  }

  applyFilters(): void {
    this.applied = { ...this.draft };
    this.page = 1;
    this.syncView();
  }

  exportCsv(): void {
    const filtered = this.getFilteredRows();
    const headers = this.columns.map(c => c.label);
    const csvRows = [headers.join(',')].concat(filtered.map(row =>
      this.columns.map(col => `"${(this.pick(row, col.aliases) || '').replace(/"/g, '""')}"`).join(',')
    ));
    const csv = csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'stage-analytics.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  resetFilters(): void {
    this.draft = { jobId: 'all', total: 'all', pagesOk: 'all', search: '' };
    this.applyFilters();
  }

  prevPage(): void {
    if (this.page <= 1) return;
    this.page -= 1;
    this.syncView();
  }

  nextPage(): void {
    if (this.page >= this.totalPages) return;
    this.page += 1;
    this.syncView();
  }

  pageSizeChange(): void {
    this.page = 1;
    this.syncView();
  }

  trackBy(_: number, item: { values: Record<string, string> }): string {
    return item.values['jobId'] || '';
  }

  private syncDataset(): void {
    this.normalized = this.normalize(this.data?.rows || []);
    this.jobIds = Array.from(new Set(this.normalized.map((r) => this.pick(r, ['job id', 'jobid', 'job']) ?? '')))
      .filter(val => val !== '')
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    this.pagesOkValues = Array.from(new Set(this.normalized.map((r) => this.pick(r, ['pages ok', 'pages_ok', 'pagesok']) ?? '')))
      .filter(val => val !== '')
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
    this.syncView();
  }

  private syncView(): void {
    let filtered = this.getFilteredRows();
    // Apply sorting based on sortField and sortDirection
    if (this.sortField) {
      const col = this.columns.find(c => c.key === this.sortField);
      if (col) {
        filtered = filtered.sort((a, b) => {
          const left = (this.pick(a, col.aliases) || '').toString();
          const right = (this.pick(b, col.aliases) || '').toString();
          // try numeric comparison
          const leftNum = Number(left.match(/-?\d+(?:\.\d+)?/)?.[0] || NaN);
          const rightNum = Number(right.match(/-?\d+(?:\.\d+)?/)?.[0] || NaN);
          let cmp = 0;
          if (!Number.isNaN(leftNum) && !Number.isNaN(rightNum)) {
            cmp = leftNum === rightNum ? 0 : leftNum < rightNum ? -1 : 1;
          } else {
            cmp = left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' });
          }
          return this.sortDirection === 'asc' ? cmp : -cmp;
        });
      }
    }
    this.totalRows = filtered.length;
    this.totalPages = Math.max(1, Math.ceil(filtered.length / this.pageSize));
    this.page = Math.min(Math.max(this.page, 1), this.totalPages);
    const start = (this.page - 1) * this.pageSize;
    const pageRows = filtered.slice(start, start + this.pageSize).map((r) => ({ values: this.mapRow(r) }));
    this.rows = pageRows;
    this.summary = filtered.length
      ? `Showing ${start + 1} to ${Math.min(start + pageRows.length, filtered.length)} of ${filtered.length} rows`
      : 'Showing 0 to 0 of 0 rows';
  }

  private getFilteredRows(): Record<string, string>[] {
    const search = (this.applied.search || '').trim().toLowerCase();
    return this.normalized.filter((row) => {
      const jobId = this.pick(row, ['job id', 'jobid', 'job']) ?? '';
      const totalVal = this.pick(row, ['total', 'total time', 'total_time']) ?? '';
      const ocrVal = this.pick(row, ['ocr']) ?? '';
      const pagesOkVal = this.pick(row, ['pages ok', 'pages_ok', 'pagesok']) ?? '';

      if (this.applied.jobId !== 'all' && jobId.toLowerCase() !== this.applied.jobId.toLowerCase()) {
        return false;
      }

      if (this.applied.total !== 'all') {
        // interpret total value as seconds when possible; accept values like "1.2s" or "1200ms"
        const secs = this.parseSeconds(totalVal);
        if (this.applied.total === '<1' && !(secs < 1)) return false;
        if (this.applied.total === '1-3' && !(secs >= 1 && secs <= 3)) return false;
        if (this.applied.total === '>3' && !(secs > 3)) return false;
      }

      if (this.applied.pagesOk !== 'all') {
        if (pagesOkVal.toLowerCase() !== this.applied.pagesOk.toLowerCase()) return false;
      }

      if (search) {
        const hay = `${jobId} ${ocrVal} ${totalVal}`.toLowerCase();
        if (!hay.includes(search)) return false;
      }

      return true;
    });
  }

  private mapRow(row: Record<string, string>): Record<string, string> {
    const values: Record<string, string> = {};
    console.log('Stage Analytics Card Row:', row);
    this.columns.forEach((col) => {
      values[col.key] = this.pick(row, col.aliases) ?? '—';
    });
    return values;
  }

  private normalize(rows: Array<{ [key: string]: string }>): Record<string, string>[] {
    return rows.map((r) => {
      const out: Record<string, string> = {};
      Object.entries(r).forEach(([k, v]) => {
        out[this.nKey(k)] = String(v || '').trim();
      });
      return out;
    });
  }

  private pick(row: any, aliases: string[]): string | undefined {
    const keys = aliases.map((a) => this.nKey(a));
    
    for (const k of keys) {
      if (row[k] !== undefined && row[k] !== '') return String(row[k]);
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
        for (const k of keys) {
          if (nestedObj[k] !== undefined && nestedObj[k] !== '') return String(nestedObj[k]);
        }
        // Substring check
        for (const [k, v] of Object.entries(nestedObj)) {
          if (keys.some((a) => k.toLowerCase().includes(a) || a.includes(k.toLowerCase()))) {
            if (v !== undefined && v !== '') return String(v);
          }
        }
      }
    }
    
    for (const [k, v] of Object.entries(row)) {
      if (keys.some((a) => k.includes(a) || a.includes(k))) {
        if (v !== undefined && v !== '') return String(v);
      }
    }
    return undefined;
  }

  private nKey(s: string): string {
    return (s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  private parseSeconds(value: string): number {
    if (!value) return 0;
    const asNum = Number((value || '').match(/\d+(?:\.\d+)?/)?.[0] || '0');
    if (/(ms)$/i.test(value)) return asNum / 1000;
    return asNum;
  }

}
