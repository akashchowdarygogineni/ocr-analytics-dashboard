import { Component, Input, OnChanges, SimpleChanges, ViewChild, ElementRef, OnDestroy } from '@angular/core';

import Chart from 'chart.js/auto';
interface QueueDataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}


@Component({
  selector: 'app-queue-health-widget',
  templateUrl: './queue-health-widget.component.html',
  styleUrls: ['./queue-health-widget.component.css']
})
export class QueueHealthWidgetComponent implements OnChanges, OnDestroy {
  @Input() data: QueueDataset | null = null;
  @Input() htmlContent: string = '';
  @Input() chartData: {
    timestamps: string[];
    ready: (number | null)[];
    unacked: (number | null)[];
    pagesPerMin: (number | null)[];
  } | null = null;
  @Input() htmlReport: string = '';
  @Input() hasHtmlReport: boolean = false;
  @Input() showEmptyState: boolean = false;

  // Modal state for full view
  expandedOpen = false;

  // Draft filter values
  rows: Array<Record<string, string>> = [];
  normalized: Record<string, string>[] = [];
  stages: string[] = [];
  headers: string[] = [];

  private chart: any = null;
  private modalChart: any = null;

  private _qChartCanvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('qChartCanvas') set qChartCanvas(content: ElementRef<HTMLCanvasElement>) {
    if (content) {
      this._qChartCanvas = content;
      this.renderChart();
    }
  }
  get qChartCanvas(): ElementRef<HTMLCanvasElement> {
    return this._qChartCanvas;
  }

  private _qChartCanvasModal!: ElementRef<HTMLCanvasElement>;
  @ViewChild('qChartCanvasModal') set qChartCanvasModal(content: ElementRef<HTMLCanvasElement>) {
    if (content) {
      this._qChartCanvasModal = content;
      this.renderChart();
    }
  }
  get qChartCanvasModal(): ElementRef<HTMLCanvasElement> {
    return this._qChartCanvasModal;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['chartData'] || changes['showEmptyState']) {
      this.renderChart();
    }
    if (changes['data']) {
      // Temporary runtime verification for the queue health UI binding.
      // eslint-disable-next-line no-console
      console.log('Queue Depth widget input changed', {
        hasData: !!this.data,
        rows: this.data?.rows?.length || 0
      });
      this.syncDataset();
    }
  }

  openExpanded(): void {
    this.expandedOpen = true;
    this.renderChart();
  }

  closeExpanded(): void {
    this.expandedOpen = false;
    if (this.modalChart) {
      this.modalChart.destroy();
      this.modalChart = null;
    }
  }

  exportCsv(): void {
    if (!this.headers || !this.headers.length) return;
    const rows = this.rows;
    const csvRows = [this.headers.join(',')].concat(rows.map(r =>
      this.headers.map(h => `"${(r[this.nKey(h)] || '').replace(/"/g, '""')}"`).join(',')
    ));
    const csv = csvRows.join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'queue-depth.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  private syncDataset(): void {
    this.normalized = this.normalizeDataset(this.data?.rows || []);
    if (this.data?.headers && this.data.headers.length) {
      this.headers = this.data.headers.map(h => String(h));
    } else if (this.data?.rows && this.data.rows.length) {
      const first = this.data.rows[0];
      this.headers = Object.keys(first).map(k => String(k));
    } else {
      this.headers = [];
    }
    this.rows = this.normalized.map(r => r);
    // eslint-disable-next-line no-console
    console.log('Queue Health widget rendered rows', this.rows.length);
  }

  private normalizeDataset(rows: Array<{ [key: string]: string }>): Record<string, string>[] {
    return rows.map(r => {
      const out: Record<string, string> = {};
      Object.entries(r).forEach(([k, v]) => out[this.nKey(k)] = String(v || '').trim());
      return out;
    });
  }

  pick(row: Record<string, string>, aliases: string[]): string {
    const keys = aliases.map(a => this.nKey(a));
    for (const k of keys) if (row[k]) return row[k];
    for (const [k, v] of Object.entries(row)) if (keys.some(a => k.includes(a) || a.includes(k))) return v;
    return '';
  }

  private nKey(s: string): string { return (s||'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().replace(/\s+/g,' '); }

  getBadgeClass(row: Record<string,string>): string {
    const s = (this.pick(row, ['status']) || '').toLowerCase();
    if (s.includes('warn') || s.includes('high')) return 'warning';
    if (s.includes('crit') || s.includes('error') || s.includes('breach')) return 'critical';
    return 'ok';
  }

  trackByStage = (_: number, row: Record<string, string>): string => {
    return this.pick(row, ['stage']) || JSON.stringify(row);
  };

  ngOnDestroy(): void {
    if (this.chart) {
      this.chart.destroy();
    }
    if (this.modalChart) {
      this.modalChart.destroy();
    }
  }

  private renderChart(): void {
    if (!this.chartData || this.showEmptyState) return;

    // We need to wait for the canvas to be in the DOM
    setTimeout(() => {
      this.buildChartInstance();
    }, 0);
  }

  private buildChartInstance(): void {
    if (this.chart) {
      this.chart.destroy();
      this.chart = null;
    }

    if (this.qChartCanvas && this.qChartCanvas.nativeElement) {
      const ctx = this.qChartCanvas.nativeElement.getContext('2d');
      if (ctx) {
        this.chart = this.createChart(this.qChartCanvas.nativeElement, this.chartData, 220);
      }
    }

    if (this.expandedOpen) {
      if (this.modalChart) {
        this.modalChart.destroy();
        this.modalChart = null;
      }
      if (this.qChartCanvasModal && this.qChartCanvasModal.nativeElement) {
        const ctx = this.qChartCanvasModal.nativeElement.getContext('2d');
        if (ctx) {
          this.modalChart = this.createChart(this.qChartCanvasModal.nativeElement, this.chartData, 350);
        }
      }
    }
  }

  private createChart(canvas: HTMLCanvasElement, data: any, height: number): any {
    return new Chart(canvas, {
      type: 'line',
      data: {
        labels: data.timestamps,
        datasets: [
          {
            label: 'Ready',
            data: data.ready,
            borderColor: '#60a5fa',
            backgroundColor: 'rgba(96,165,250,.15)',
            tension: 0.3,
            fill: true,
            pointRadius: 2,
            yAxisID: 'yLeft'
          },
          {
            label: 'Unacked',
            data: data.unacked,
            borderColor: '#fb923c',
            backgroundColor: 'rgba(251,146,60,.1)',
            tension: 0.3,
            fill: false,
            pointRadius: 2,
            yAxisID: 'yLeft'
          },
          {
            label: 'Pages/min',
            data: data.pagesPerMin,
            borderColor: '#c084fc',
            backgroundColor: 'rgba(192,132,252,.1)',
            tension: 0.3,
            fill: false,
            pointRadius: 3,
            borderWidth: 2,
            spanGaps: true,
            yAxisID: 'yRight'
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: { legend: { labels: { color: '#94a3b8', font: { size: 11 } } } },
        scales: {
          x: { ticks: { color: '#64748b', maxRotation: 0, autoSkip: true, maxTicksLimit: 12 }, grid: { color: '#1a2234' } },
          yLeft: {
            type: 'linear',
            position: 'left',
            ticks: { color: '#64748b' },
            grid: { color: '#1a2234' },
            title: { display: true, text: 'Messages / VMs', color: '#64748b', font: { size: 11 } }
          },
          yRight: {
            type: 'linear',
            position: 'right',
            ticks: { color: '#a78bfa' },
            grid: { drawOnChartArea: false },
            title: { display: true, text: 'Pages/min', color: '#a78bfa', font: { size: 11 } }
          }
        }
      }
    });
  }
}