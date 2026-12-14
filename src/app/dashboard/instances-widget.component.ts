import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';

interface InstancesDataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}

interface InstanceColumnDef {
  key: string;
  label: string;
  aliases: string[];
}

interface InstancesDraftFilters {
  instanceId: string;
  type: string;
  jobsDone: string;
  search: string;
}

interface InstancesExpandedFilters {
  instanceId: string;
  type: string;
  firstSeen: string;
  pagesProcessed: string;
  jobsDone: string;
  servers: string;
  inst: string;
  sortField: string;
  sortDirection: 'asc' | 'desc';
  page: number;
  pageSize: number;
}

interface InstanceViewRow {
  values: Record<string, string>;
}

@Component({
  selector: 'app-instances-widget',
  templateUrl: './instances-widget.component.html',
  styleUrls: ['./instances-widget.component.css']
})
export class InstancesWidgetComponent implements OnChanges {
  @Input() data: InstancesDataset | null = null;

  readonly compactColumns: InstanceColumnDef[] = [
    { key: 'instanceId', label: 'INSTANCE ID', aliases: ['instance id', 'instanceid', 'id'] },
    { key: 'type', label: 'TYPE', aliases: ['type', 'kind', 'role'] },
    { key: 'firstSeen', label: 'FIRST SEEN', aliases: ['first seen', 'created at', 'started at'] },
    { key: 'pagesProcessed', label: 'PAGES PROCESSED', aliases: ['pages processed', 'pages', 'processed pages'] },
    { key: 'jobsDone', label: 'JOBS DONE', aliases: ['jobs done', 'jobs completed', 'completed jobs', 'jobs'] },
    { key: 'servers', label: 'SERVERS', aliases: ['servers', 'server', 'host'] },
    { key: 'inst', label: 'INST', aliases: ['inst', 'instance', 'role', 'kind'] }
  ];

  readonly expandedColumns: InstanceColumnDef[] = [...this.compactColumns];

  compactDraft: InstancesDraftFilters = {
    instanceId: 'all',
    type: 'all',
    jobsDone: 'all',
    search: ''
  };

  private compactApplied: InstancesDraftFilters = {
    instanceId: 'all',
    type: 'all',
    jobsDone: 'all',
    search: ''
  };

  compactRows: InstanceViewRow[] = [];
  compactTotalRows = 0;
  compactTotalPages = 1;
  compactPage = 1;
  compactPageSize = 5;
  compactSummary = 'Showing 0 to 0 of 0 rows';
  compactInstanceIds: string[] = [];
  compactTypes: string[] = [];
  compactJobsDone: string[] = [];

  expandedOpen = false;
  expandedFilters: InstancesExpandedFilters = {
    instanceId: '',
    type: '',
    firstSeen: '',
    pagesProcessed: '',
    jobsDone: '',
    servers: '',
    inst: '',
    sortField: 'instanceId',
    sortDirection: 'desc',
    page: 1,
    pageSize: 10
  };

  expandedRows: InstanceViewRow[] = [];
  expandedTotalRows = 0;
  expandedTotalPages = 1;
  expandedSummary = 'Showing 0 to 0 of 0 rows';

  private normalizedRows: Record<string, string>[] = [];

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
      instanceId: 'all',
      type: 'all',
      jobsDone: 'all',
      search: ''
    };
    this.applyCompactFilters();
  }

  applyExpandedFilters(): void {
    this.expandedFilters.page = 1;
    this.syncViews();
  }

  resetExpandedFilters(): void {
    this.expandedFilters = {
      instanceId: '',
      type: '',
      firstSeen: '',
      pagesProcessed: '',
      jobsDone: '',
      servers: '',
      inst: '',
      sortField: 'instanceId',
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
          this.expandedColumns.map((column) => `"${(row.values[column.key] || '').replace(/"/g, '""')}"`).join(',')
        )
      )
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = 'instances.csv';
    anchor.click();
    URL.revokeObjectURL(url);
  }

  trackByKey(_: number, row: InstanceViewRow): string {
    return row.values['instanceId'] || row.values['type'] || row.values['servers'] || '';
  }

  private syncDataset(): void {
    this.normalizedRows = this.normalizeDataset(this.data?.rows || []);
    this.compactInstanceIds = this.uniqueValues(['instance id', 'instanceid', 'id']);
    this.compactTypes = this.uniqueValues(['type', 'kind', 'role']);
    this.compactJobsDone = this.uniqueValues(['jobs done', 'jobs completed', 'completed jobs', 'jobs']);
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
      const instanceId = this.pickValue(row, ['instance id', 'instanceid', 'id']);
      const type = this.pickValue(row, ['type', 'kind', 'role']);
      const jobsDone = this.pickValue(row, ['jobs done', 'jobs completed', 'completed jobs', 'jobs']);
      const server = this.pickValue(row, ['servers', 'server', 'host']);

      if (this.compactApplied.instanceId !== 'all' && instanceId.toLowerCase() !== this.compactApplied.instanceId.toLowerCase()) {
        return false;
      }

      if (this.compactApplied.type !== 'all' && type.toLowerCase() !== this.compactApplied.type.toLowerCase()) {
        return false;
      }

      if (this.compactApplied.jobsDone !== 'all' && jobsDone.toLowerCase() !== this.compactApplied.jobsDone.toLowerCase()) {
        return false;
      }

      const search = this.compactApplied.search.trim().toLowerCase();
      if (search && !`${instanceId} ${type} ${server}`.toLowerCase().includes(search)) {
        return false;
      }

      return true;
    });
  }

  private getExpandedFilteredRows(): InstanceViewRow[] {
    const rows = this.normalizedRows.filter((row) => {
      const instanceId = this.pickValue(row, ['instance id', 'instanceid', 'id']);
      const type = this.pickValue(row, ['type', 'kind', 'role']);
      const firstSeen = this.pickValue(row, ['first seen', 'created at', 'started at']);
      const pagesProcessed = this.pickValue(row, ['pages processed', 'pages', 'processed pages']);
      const jobsDone = this.pickValue(row, ['jobs done', 'jobs completed', 'completed jobs', 'jobs']);
      const servers = this.pickValue(row, ['servers', 'server', 'host']);
      const inst = this.pickValue(row, ['inst', 'instance', 'role', 'kind']);

      return this.matches(instanceId, this.expandedFilters.instanceId)
        && this.matches(type, this.expandedFilters.type)
        && this.matches(firstSeen, this.expandedFilters.firstSeen)
        && this.matches(pagesProcessed, this.expandedFilters.pagesProcessed)
        && this.matches(jobsDone, this.expandedFilters.jobsDone)
        && this.matches(servers, this.expandedFilters.servers)
        && this.matches(inst, this.expandedFilters.inst);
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

  private mapRow(row: Record<string, string>): InstanceViewRow {
    const values: Record<string, string> = {};
    this.compactColumns.forEach((column) => {
      values[column.key] = this.pickValue(row, column.aliases);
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

  private aliasesForKey(key: string): string[] {
    const found = this.compactColumns.find((column) => column.key === key);
    return found?.aliases || [key];
  }

  private uniqueValues(aliases: string[]): string[] {
    const values = new Set<string>();
    this.normalizedRows.forEach((row) => {
      const value = this.pickValue(row, aliases);
      if (value) {
        values.add(value);
      }
    });

    return Array.from(values).sort((left, right) => left.localeCompare(right, undefined, { numeric: true, sensitivity: 'base' }));
  }
}