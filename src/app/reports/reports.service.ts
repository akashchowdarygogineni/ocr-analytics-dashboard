import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { map, Observable } from 'rxjs';

import { environment } from '../../environments/environment';

export type ReportType = 'weekly' | 'monthly' | 'this-month';
export type OrganizationFilter = 'all' | 'external';

export interface ReportRequest {
  reportType: ReportType;
  organizationFilter: OrganizationFilter;
}

export interface ReportPreviewRow {
  numberOfFiles: string;
  numberOfPages: string;
  totalProcessingTime: string;
  totalProcessingTimeWithoutAutoScale: string;
  organizationCount: string;
  deletedFilesCount: string;
}

export interface GeneratedReport {
  reportType: ReportType;
  organizationFilter: OrganizationFilter;
  periodStart: Date;
  periodEnd: Date;
  previewRows: ReportPreviewRow[];
  summary: {
    numberOfFiles: number;
    numberOfPages: number;
    totalProcessingTimeSeconds: number;
    totalProcessingTimeWithoutAutoScaleSeconds: number;
    organizationCount: number;
    deletedFilesCount: number;
  };
  rawData: any[];
  fileName: string;
  hasData: boolean;
}

interface ParsedTableRow {
  values: Record<string, string>;
}

@Injectable({
  providedIn: 'root'
})
export class ReportsService {
  private readonly endpoint = 'https://stgusbeprv.web.moocpedia.com/dashboard/ocr-report/';

  constructor(private http: HttpClient) {}

  generateReport(request: ReportRequest): Observable<GeneratedReport> {
    const period = this.resolvePeriod(request.reportType);
    let params = new HttpParams()
      .set('key', '45678#$!%@!%@*@GJGHJ')
      .set('source', 'reports-page')
      .set('start_dt', this.formatApiDate(period.start))
      .set('end_dt', this.formatApiDate(period.end));

    if (request.organizationFilter === 'external') {
      const exclusions = [
        'Continual Engine',
        'ContinualEngine',
        'continualengine',
        'CONTINUALENGINE',
        'CONTINUAL ENGINE'
      ];
      exclusions.forEach(org => {
        params = params.append('org_exclude', org);
      });
    }

    return this.http.get(this.endpoint, {
      params,
      responseType: 'text'
    }).pipe(
      map((response) => this.parseReportResponse(response || '', request, period))
    );
  }

  private parseReportResponse(response: string, request: ReportRequest, period: { start: Date; end: Date }): GeneratedReport {
    const doc = new DOMParser().parseFromString(response, 'text/html');
    const table = this.findRecentJobsTable(doc);
    const rows = table ? this.parseTable(table) : [];

    const filteredRows = rows.filter((row) => {
      if (!this.isWithinPeriod(row, period)) {
        return false;
      }
      return true;
    });

    // Try to extract Total Jobs from the HTML summary if it exists
    let totalJobs: string | number = 'Unknown';
    const allText = doc.body.textContent || '';
    const totalJobsMatch = allText.match(/(?:total jobs|files|documents).*?(\d+)/i);
    if (totalJobsMatch) {
      totalJobs = parseInt(totalJobsMatch[1], 10);
    }

    const isBlankOrDash = (val: string) => !val || val.trim() === '' || val.trim() === '--' || val.trim() === '—';

    const numberOfFiles = filteredRows.length;
    console.log('Files Count:', numberOfFiles);

    const numberOfPages = filteredRows.reduce((sum, row) => sum + this.parseNumericValue(this.pickValue(row.values, ['pages', 'page count'])), 0);
    console.log('Pages Sum:', numberOfPages);

    filteredRows.forEach(row => {
      console.log('Processing Time Row:', this.pickValue(row.values, ['total time', 'p95 proc time', 'processing time']));
    });

    const totalProcessingTimeSeconds = filteredRows.reduce((sum, row) => sum + this.parseProcessingSeconds(row.values), 0);
    console.log('Total Processing Seconds:', totalProcessingTimeSeconds);
    
    const totalProcessingTimeWithoutAutoScaleSeconds = filteredRows.reduce((sum, row) => {
      const pages = this.parseNumericValue(this.pickValue(row.values, ['pages', 'page count']));
      const timeSeconds = this.parseProcessingSeconds(row.values);
      if (pages > 30) {
        return sum + (timeSeconds * 4);
      }
      return sum + timeSeconds;
    }, 0);
    
    const formattedTime = this.formatDuration(totalProcessingTimeSeconds);
    console.log('Formatted Processing Time:', formattedTime);
    
    const allOrgs = filteredRows.map((row) => this.pickValue(row.values, ['organization', 'org']));
    console.log('Organizations Found:', allOrgs);

    const validOrgs = allOrgs.filter((org) => org && !isBlankOrDash(org));
    const uniqueOrganizations = Array.from(new Set(validOrgs));
    console.log('Distinct Organizations:', uniqueOrganizations);
    
    const organizationCount = uniqueOrganizations.length;
    console.log('Organization Count:', organizationCount);
    
    let deletedFilesCount = 0;
    filteredRows.forEach(row => {
      const org = this.pickValue(row.values, ['organization', 'org']);
      const user = this.pickValue(row.values, ['user', 'user email', 'email']);
      if (isBlankOrDash(org) || isBlankOrDash(user)) {
        deletedFilesCount++;
      }
    });

    const summary = {
      numberOfFiles,
      numberOfPages,
      totalProcessingTimeSeconds,
      totalProcessingTimeWithoutAutoScaleSeconds,
      organizationCount,
      deletedFilesCount
    };

    return {
      reportType: request.reportType,
      organizationFilter: request.organizationFilter,
      periodStart: period.start,
      periodEnd: period.end,
      previewRows: numberOfFiles > 0 ? [this.formatPreviewRow(summary)] : [],
      summary,
      rawData: filteredRows,
      fileName: this.buildFileName(request.reportType, period.end),
      hasData: numberOfFiles > 0
    };
  }

  private parseTable(table: HTMLTableElement): ParsedTableRow[] {
    const headerCells = Array.from(table.querySelectorAll('thead th, tr:first-child th'));
    const headers = headerCells.length
      ? headerCells.map((header) => this.normalizeKey(header.textContent || ''))
      : Array.from(table.querySelectorAll('tr:first-child td')).map((cell) => this.normalizeKey(cell.textContent || ''));

    const bodyRows = Array.from(table.querySelectorAll('tbody tr'));
    return bodyRows.map((row) => {
      const cells = Array.from(row.querySelectorAll('td,th'));
      const values: Record<string, string> = {};
      headers.forEach((header, index) => {
        const cell = cells[index] as HTMLTableCellElement | undefined;
        values[header] = (cell?.textContent || '').trim();
      });
      return { values };
    });
  }

  private findRecentJobsTable(doc: Document): HTMLTableElement | null {
    const tables = Array.from(doc.querySelectorAll('table')) as HTMLTableElement[];
    return tables.find((table) => {
      const headers = Array.from(table.querySelectorAll('thead th, tr:first-child th, tr:first-child td'))
        .map((cell) => this.normalizeKey(cell.textContent || ''));
      return headers.includes('job id') && headers.includes('pages');
    }) || tables[0] || null;
  }

  private isWithinPeriod(row: ParsedTableRow, period: { start: Date; end: Date }): boolean {
    const startValue = this.pickValue(row.values, ['start date', 'startdate', 'start_date', 'started at', 'startedat', 'started_at', 'created at', 'createdat', 'created_at', 'start time', 'starttime', 'start_time']);
    const endValue = this.pickValue(row.values, ['end date', 'enddate', 'end_date', 'completed at', 'completedat', 'completed_at', 'finished at', 'finishedat', 'finished_at', 'end time', 'endtime', 'end_time']);
    const date = this.parseDate(startValue) || this.parseDate(endValue);

    if (!date) {
      return false;
    }

    return date.getTime() >= period.start.getTime() && date.getTime() <= period.end.getTime();
  }

  private matchesOrganizationFilter(row: ParsedTableRow, filter: OrganizationFilter): boolean {
    if (filter === 'all') {
      return true;
    }

    const organization = this.pickValue(row.values, ['organization', 'org']);
    return organization ? !/continual\s*engine/i.test(organization) : false;
  }

  private parseProcessingSeconds(values: Record<string, string>): number {
    const explicit = this.pickValue(values, ['total time', 'total time', 'p95 proc time', 'processing time']);
    if (explicit) {
      return this.parseDurationSeconds(explicit);
    }

    const startValue = this.pickValue(values, ['start date', 'startdate', 'start_date', 'started at', 'startedat', 'started_at', 'created at', 'createdat', 'created_at', 'start time', 'starttime', 'start_time']);
    const endValue = this.pickValue(values, ['end date', 'enddate', 'end_date', 'completed at', 'completedat', 'completed_at', 'finished at', 'finishedat', 'finished_at', 'end time', 'endtime', 'end_time']);
    const startDate = this.parseDate(startValue);
    const endDate = this.parseDate(endValue);

    if (startDate && endDate) {
      return Math.max(0, (endDate.getTime() - startDate.getTime()) / 1000);
    }

    return 0;
  }

  private formatPreviewRow(summary: GeneratedReport['summary']): ReportPreviewRow {
    return {
      numberOfFiles: this.formatInteger(summary.numberOfFiles),
      numberOfPages: this.formatInteger(summary.numberOfPages),
      totalProcessingTime: this.formatDuration(summary.totalProcessingTimeSeconds),
      totalProcessingTimeWithoutAutoScale: this.formatDuration(summary.totalProcessingTimeWithoutAutoScaleSeconds),
      organizationCount: this.formatInteger(summary.organizationCount),
      deletedFilesCount: this.formatInteger(summary.deletedFilesCount)
    };
  }

  private resolvePeriod(reportType: ReportType): { start: Date; end: Date } {
    const end = new Date();
    const start = new Date(end);

    if (reportType === 'weekly') {
      start.setDate(start.getDate() - 7);
      return { start, end };
    }

    if (reportType === 'this-month') {
      start.setDate(1);
      start.setHours(0, 0, 0, 0);
      return { start, end };
    }

    start.setDate(start.getDate() - 30);
    return { start, end };
  }

  private buildFileName(reportType: ReportType, date: Date): string {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    if (reportType === 'weekly') {
      return `Weekly_Report_${year}_${month}_${day}.xlsx`;
    }

    if (reportType === 'this-month') {
      return `This_Month_Report_${year}_${month}_${day}.xlsx`;
    }

    return `Monthly_Report_${year}_${month}.xlsx`;
  }

  private formatApiDate(date: Date): string {
    const pad = (value: number): string => String(value).padStart(2, '0');
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
  }

  private parseDate(value: string): Date | null {
    const text = (value || '').trim();
    if (!text) {
      return null;
    }

    const normalized = text.includes('T') ? text : text.replace(' ', 'T');
    const date = new Date(normalized);
    return Number.isNaN(date.getTime()) ? null : date;
  }

  private parseDurationSeconds(value: string): number {
    const text = (value || '').trim().toLowerCase();
    if (!text) {
      return 0;
    }

    const hours = Number((text.match(/(\d+(?:\.\d+)?)\s*h/) || [])[1] || '0');
    const minutes = Number((text.match(/(\d+(?:\.\d+)?)\s*m/) || [])[1] || '0');
    const seconds = Number((text.match(/(\d+(?:\.\d+)?)\s*s/) || [])[1] || '0');

    if (text.includes('h') || text.includes('m') || text.includes('s')) {
      return (Number.isFinite(hours) ? hours * 3600 : 0) + (Number.isFinite(minutes) ? minutes * 60 : 0) + (Number.isFinite(seconds) ? seconds : 0);
    }

    const numeric = Number(text.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private formatDuration(totalSeconds: number): string {
    const safeSeconds = Math.max(0, Math.round(totalSeconds));
    if (safeSeconds === 0) return '0s';

    const hours = Math.floor(safeSeconds / 3600);
    const minutes = Math.floor((safeSeconds % 3600) / 60);
    const seconds = safeSeconds % 60;

    const parts = [];
    if (hours > 0) parts.push(`${hours}h`);
    if (minutes > 0) parts.push(`${minutes}m`);
    if (seconds > 0 || parts.length === 0) parts.push(`${seconds}s`);

    return parts.join(' ');
  }

  private formatInteger(value: number): string {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Number.isFinite(value) ? value : 0);
  }

  private normalizeKey(value: string): string {
    return (value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
  }

  private pickValue(values: Record<string, string>, aliases: string[]): string {
    const normalizedAliases = aliases.map((alias) => this.normalizeKey(alias));

    for (const alias of normalizedAliases) {
      if (values[alias]) {
        return values[alias];
      }
    }

    for (const [key, value] of Object.entries(values)) {
      if (normalizedAliases.some((alias) => key.includes(alias) || alias.includes(key))) {
        if (value) {
          return value;
        }
      }
    }

    return '';
  }

  private parseNumericValue(value: string): number {
    const numeric = Number(String(value || '').replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }
}