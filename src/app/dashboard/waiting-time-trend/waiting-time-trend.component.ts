import { Component, Input, OnChanges, SimpleChanges, ViewChild, ElementRef, OnDestroy } from '@angular/core';
import { Chart, ChartConfiguration } from 'chart.js/auto';

@Component({
  selector: 'app-waiting-time-trend',
  templateUrl: './waiting-time-trend.component.html',
  styleUrls: ['./waiting-time-trend.component.css']
})
export class WaitingTimeTrendComponent implements OnChanges, OnDestroy {
  @Input() data: { headers: string[]; rows: Array<{ [key: string]: string }> } | null = null;

  @ViewChild('trendChartCanvas') trendChartCanvas!: ElementRef<HTMLCanvasElement>;
  private chartInstance?: Chart<'bar'>;

  showChart = false;
  selectedUnit: 'Seconds' | 'Minutes' | 'Hours' = 'Hours';
  private hasLoadedOnce = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data']) {
      if (this.data) {
        if (!this.hasLoadedOnce) {
          this.selectedUnit = 'Hours';
          this.hasLoadedOnce = true;
        } else {
          this.selectedUnit = 'Seconds';
        }
      }
      this.processData();
    }
  }

  ngOnDestroy(): void {
    if (this.chartInstance) {
      this.chartInstance.destroy();
    }
  }

  onUnitChange(event: Event): void {
    const target = event.target as HTMLSelectElement;
    if (target && (target.value === 'Seconds' || target.value === 'Minutes' || target.value === 'Hours')) {
      this.selectedUnit = target.value as any;
      this.processData();
    }
  }

  private processData(): void {
    if (!this.data || !this.data.rows || this.data.rows.length === 0) {
      this.showChart = false;
      this.destroyChart();
      return;
    }

    const waitByDate = new Map<string, { totalWait: number; count: number }>();

    for (const row of this.data.rows) {
      // Find start time and queue wait using aliases
      const startTimeRaw = this.pickValue(row, ['start time', 'timestamp', 'date', 'created']);
      const queueWaitRaw = this.pickValue(row, ['queue wait', 'wait time', 'queue']);

      if (!startTimeRaw) {
        continue;
      }

      const dateKey = this.extractDate(startTimeRaw);
      if (!dateKey) {
        continue;
      }

      const waitSeconds = this.parseDurationSeconds(queueWaitRaw);

      const existing = waitByDate.get(dateKey) || { totalWait: 0, count: 0 };
      waitByDate.set(dateKey, {
        totalWait: existing.totalWait + waitSeconds,
        count: existing.count + 1
      });
    }

    if (waitByDate.size === 0) {
      this.showChart = false;
      this.destroyChart();
      return;
    }

    this.showChart = true;

    const sortedDates = Array.from(waitByDate.keys()).sort((a, b) => new Date(a).getTime() - new Date(b).getTime());
    
    // Formatting the labels nicely
    const labels = sortedDates.map(d => {
      const parts = d.split('-');
      if (parts.length === 3) {
        const parsed = new Date(d);
        if (!isNaN(parsed.getTime())) {
           const day = parsed.getDate().toString().padStart(2, '0');
           const month = parsed.toLocaleDateString('en-US', { month: 'short' });
           return `${day} ${month}`;
        }
      }
      return d;
    });

    const values = sortedDates.map(d => {
      let val = waitByDate.get(d)?.totalWait || 0;
      if (this.selectedUnit === 'Hours') {
        val = val / 3600;
        return Number(val.toFixed(2));
      } else if (this.selectedUnit === 'Minutes') {
        val = val / 60;
        return Number(val.toFixed(2));
      }
      return Number(val.toFixed(1));
    });

    const counts = sortedDates.map(d => waitByDate.get(d)?.count || 0);

    // Need timeout to let Angular render the canvas if it was hidden
    setTimeout(() => {
      this.renderChart(labels, values, counts);
    }, 0);
  }

  private renderChart(labels: string[], values: number[], counts: number[]): void {
    if (!this.trendChartCanvas || !this.trendChartCanvas.nativeElement) {
      return;
    }

    this.destroyChart();

    let yAxisTitle = 'Total Waiting Time (s)';
    let tooltipSuffix = 'sec';

    if (this.selectedUnit === 'Hours') {
      yAxisTitle = 'Total Waiting Time (hrs)';
      tooltipSuffix = 'hrs';
    } else if (this.selectedUnit === 'Minutes') {
      yAxisTitle = 'Total Waiting Time (min)';
      tooltipSuffix = 'min';
    }

    const config: ChartConfiguration<'bar'> = {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: yAxisTitle,
          data: values,
          backgroundColor: '#0078d4', // Use a nice blue matching Azure theme
          borderColor: '#005a9e',
          borderWidth: 1,
          borderRadius: 4,
          hoverBackgroundColor: '#005a9e'
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (context) => {
                 return `Date: ${context[0].label}`;
              },
              label: (context) => {
                const val = context.raw as number;
                return `Total Waiting Time: ${val} ${tooltipSuffix}`;
              },
              afterLabel: (context) => {
                const count = counts[context.dataIndex];
                return `Jobs Processed: ${count}`;
              }
            }
          }
        },
        scales: {
          x: {
            grid: { display: false, color: '#f3f2f1' },
            ticks: { color: '#605e5c' }
          },
          y: {
            beginAtZero: true,
            grid: { color: '#f3f2f1' },
            ticks: { color: '#605e5c' },
            title: {
              display: true,
              text: yAxisTitle,
              color: '#605e5c',
              font: { size: 11 }
            }
          }
        }
      }
    };

    this.chartInstance = new Chart(this.trendChartCanvas.nativeElement, config);
  }

  private destroyChart(): void {
    if (this.chartInstance) {
      this.chartInstance.destroy();
      this.chartInstance = undefined;
    }
  }

  private extractDate(dateTimeStr: string): string | null {
    // Looks for a date like YYYY-MM-DD
    const match = dateTimeStr.match(/(\d{4}-\d{2}-\d{2})/);
    if (match) {
      return match[1];
    }
    return null;
  }

  private pickValue(row: { [key: string]: string }, aliases: string[]): string {
    const normalizedAliases = aliases.map(a => a.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' '));
    
    // First exact alias match
    for (const alias of normalizedAliases) {
      if (row[alias]) return row[alias];
    }
    
    // Then partial match
    for (const [key, value] of Object.entries(row)) {
      const normalizedKey = key.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
      if (normalizedAliases.some(alias => normalizedKey.includes(alias) || alias.includes(normalizedKey))) {
        if (value) return value;
      }
    }
    return '';
  }

  private parseDurationSeconds(value: string | number | null | undefined): number {
    if (value === null || value === undefined) return 0;
    if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
    
    const text = String(value).trim().toLowerCase();
    if (!text) return 0;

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
}
