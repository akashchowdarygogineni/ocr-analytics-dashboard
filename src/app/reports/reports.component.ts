import { Component, OnInit } from '@angular/core';
import * as XLSX from 'xlsx';

import { GeneratedReport, OrganizationFilter, ReportPreviewRow, ReportType, ReportsService } from './reports.service';

interface SummaryCard {
  label: string;
  value: string;
}

@Component({
  selector: 'app-reports',
  templateUrl: './reports.component.html',
  styleUrls: ['./reports.component.css']
})
export class ReportsComponent implements OnInit {
  reportType: ReportType = 'monthly';
  organizationFilter: OrganizationFilter = 'all';

  loading = false;
  errorMessage = '';
  emptyMessage = 'No report data available for the selected criteria.';

  report: GeneratedReport | null = null;
  previewRows: ReportPreviewRow[] = [];
  summaryCards: SummaryCard[] = this.buildEmptySummaryCards();

  readonly reportTypeOptions: Array<{ label: string; value: ReportType }> = [
    { label: 'Weekly', value: 'weekly' },
    { label: 'Monthly', value: 'monthly' },
    { label: 'This Month', value: 'this-month' }
  ];

  readonly organizationOptions: Array<{ label: string; value: OrganizationFilter }> = [
    { label: 'All', value: 'all' },
    { label: 'External', value: 'external' }
  ];

  readonly tableColumns = [
    'Number Of Files',
    'Number Of Pages',
    'Total Processing Time (With Auto Scale)',
    'Total Processing Time (Without Auto Scale)',
    'Organization Count',
    'Deleted Files Count'
  ];

  constructor(private reportsService: ReportsService) {}

  ngOnInit(): void {
    this.reportType = 'monthly';
    this.organizationFilter = 'all';
    this.generateReport();
  }

  generateReport(): void {
    this.loading = true;
    this.errorMessage = '';
    
    this.summaryCards = this.buildLoadingSummaryCards();

    console.log('Report Type', this.reportType);
    console.log('Organization Filter', this.organizationFilter);

    this.reportsService.generateReport({
      reportType: this.reportType,
      organizationFilter: this.organizationFilter
    }).subscribe({
      next: (report) => {
        this.bindReportData(report);
      },
      error: () => this.handleError()
    });
  }

  private pickValue(values: Record<string, string>, keys: string[]): string {
    const key = Object.keys(values || {}).find((k) => keys.includes(k.toLowerCase().trim()));
    return key ? values[key] : '';
  }

  private bindReportData(report: GeneratedReport): void {
    console.log('Raw Data', report.rawData);
    console.log('Aggregated Report', report.summary);

    this.report = report;
    this.previewRows = report.previewRows;
    this.summaryCards = this.buildSummaryCards(report);
    this.loading = false;
  }

  private handleError(): void {
    this.report = null;
    this.previewRows = [];
    this.summaryCards = this.buildEmptySummaryCards();
    this.errorMessage = 'Unable to generate report. Please try again.';
    this.loading = false;
  }

  downloadExcel(): void {
    if (!this.report || !this.previewRows.length) {
      return;
    }

    const worksheet = XLSX.utils.json_to_sheet(this.previewRows.map((row) => ({
      'Number Of Files': row.numberOfFiles,
      'Number Of Pages': row.numberOfPages,
      'Total Processing Time': row.totalProcessingTime,
      'Total Processing Time (Without Auto Scale)': row.totalProcessingTimeWithoutAutoScale,
      'Organization Count': row.organizationCount,
      'Deleted Files Count': row.deletedFilesCount
    })));

    worksheet['!cols'] = this.tableColumns.map((column) => ({ wch: Math.max(column.length + 2, 18) }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Report');
    XLSX.writeFile(workbook, this.report.fileName);
  }

  get hasReportData(): boolean {
    return !!this.report && this.previewRows.length > 0;
  }

  get reportStateLabel(): string {
    if (!this.report) {
      return 'Ready to generate a report';
    }

    const period = this.report.reportType === 'weekly' ? 'Weekly' : this.report.reportType === 'monthly' ? 'Monthly' : 'This Month';
    const organization = this.report.organizationFilter === 'all' ? 'All organizations' : 'External organizations';
    return `${period} · ${organization}`;
  }

  private buildSummaryCards(report: GeneratedReport): SummaryCard[] {
    return [
      { label: 'Number Of Files', value: this.formatInteger(report.summary.numberOfFiles) },
      { label: 'Number Of Pages', value: this.formatInteger(report.summary.numberOfPages) },
      { label: 'Total Processing Time (With Auto Scale)', value: this.formatDuration(report.summary.totalProcessingTimeSeconds) },
      { label: 'Total Processing Time (Without Auto Scale)', value: this.formatDuration(report.summary.totalProcessingTimeWithoutAutoScaleSeconds) },
      { label: 'Organization Count', value: this.formatInteger(report.summary.organizationCount) },
      { label: 'Deleted Files Count', value: this.formatInteger(report.summary.deletedFilesCount) }
    ];
  }

  private buildEmptySummaryCards(): SummaryCard[] {
    return [
      { label: 'Number Of Files', value: '—' },
      { label: 'Number Of Pages', value: '—' },
      { label: 'Total Processing Time (With Auto Scale)', value: '—' },
      { label: 'Total Processing Time (Without Auto Scale)', value: '—' },
      { label: 'Organization Count', value: '—' },
      { label: 'Deleted Files Count', value: '—' }
    ];
  }

  private buildLoadingSummaryCards(): SummaryCard[] {
    return [
      { label: 'Number Of Files', value: '--' },
      { label: 'Number Of Pages', value: '--' },
      { label: 'Total Processing Time (With Auto Scale)', value: '--:--:--' },
      { label: 'Total Processing Time (Without Auto Scale)', value: '--:--:--' },
      { label: 'Organization Count', value: '--' },
      { label: 'Deleted Files Count', value: '--' }
    ];
  }

  private formatInteger(value: number): string {
    return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value || 0);
  }

  private formatDuration(totalSeconds: number): string {
    const safeSeconds = Math.max(0, Math.round(totalSeconds || 0));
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
}