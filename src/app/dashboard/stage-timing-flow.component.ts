import { Component, Input, OnChanges, SimpleChanges } from '@angular/core';

interface StageAnalyticsDataset {
  headers: string[];
  rows: Array<{ [key: string]: string }>;
}

interface StageDefinition {
  key: string;
  label: string;
  aliases: string[];
  iconBackground: string;
  iconColor: string;
  barColor: string;
}

interface StageNodeViewModel extends StageDefinition {
  valueSeconds: number;
  valueLabel: string;
  share: number;
  isBottleneck: boolean;
}

interface RowDurations {
  upload: number;
  ocr: number;
  detection: number;
  tagging: number;
  validation: number;
  export: number;
  total: number;
}

@Component({
  selector: 'app-stage-timing-flow',
  templateUrl: './stage-timing-flow.component.html',
  styleUrls: ['./stage-timing-flow.component.css']
})
export class StageTimingFlowComponent implements OnChanges {
  @Input() data: StageAnalyticsDataset | null = null;
  @Input() recentJobsData: any | null = null;

  readonly percentileOptions = [
    { label: 'Average', value: 'average' },
    { label: 'P90', value: 'p90' },
    { label: 'P95', value: 'p95' }
  ];

  selectedPercentile: 'p90' | 'p95' | 'average' = 'p95';
  selectedPercentileLabel = 'P95';

  readonly stageDefinitions: StageDefinition[] = [
    {
      key: 'pngConv',
      label: 'PNG Conv.',
      aliases: ['png conv.', 'png conv', 'png_conv', 'pngconv', 'png conversion', 'png conversion time'],
      iconBackground: '#edf3ff',
      iconColor: '#4c7df0',
      barColor: '#4c7df0'
    },
    {
      key: 'ocr',
      label: 'OCR',
      aliases: ['ocr', 'ocr time', 'ocr ms', 'ocr elapsed', 'ocr value', 'ocr_val'],
      iconBackground: '#eef8ef',
      iconColor: '#2f9b58',
      barColor: '#7a49e0'
    },
    {
      key: 'textPdf',
      label: 'Text→PDF',
      aliases: ['text→pdf', 'text to pdf', 'text-to-pdf', 'text pdf', 'textpdf'],
      iconBackground: '#f4efff',
      iconColor: '#7a49e0',
      barColor: '#d65b6d'
    },
    {
      key: 'pdfMerge',
      label: 'PDF Merge',
      aliases: ['pdf merge', 'merge', 'pdfmerge', 'pdf merge time'],
      iconBackground: '#fff4e7',
      iconColor: '#f5a524',
      barColor: '#f5a524'
    },
    {
      key: 'total',
      label: 'Total',
      aliases: ['total', 'total time', 'runtime', 'overall time', 'overall total', 'total p95'],
      iconBackground: '#e8f6fb',
      iconColor: '#4a9dc8',
      barColor: '#6bb88a'
    },
    {
      key: 'pagesOk',
      label: 'Total Pages',
      aliases: ['pages ok', 'pages_ok', 'pagesok', 'pages completed', 'pages complete', 'pages done', 'ok pages', 'pages'],
      iconBackground: '#eef2ff',
      iconColor: '#4f7df0',
      barColor: '#8fa1b9'
    }
  ];

  stageNodes: StageNodeViewModel[] = [];
  totalP95Seconds = 0;
  totalP95Label = '0.00s';
  turnaroundTimeLabel = '0.00s';
  bottleneckShare = 0;

  queueWaitAvg = '0.0s';
  queueWaitP90 = '0.0s';
  queueWaitP95 = '0.0s';
  queueWaitAvgNumeric = 0;
  queueWaitP90Numeric = 0;
  queueWaitP95Numeric = 0;
  hasQueueWaitData = false;

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['data'] || changes['recentJobsData']) {
      this.syncStageTiming();
      this.syncQueueWaitTiming();
      this.syncTurnaroundTime();
    }
  }

  onPercentileChange(): void {
    this.syncStageTiming();
    this.syncTurnaroundTime();
    this.logDashboardRefresh();
  }

  private logDashboardRefresh(): void {
    const rawApiResponse = this.recentJobsData?.rows || [];
    const displayedValue = this.selectedPercentile === 'average' ? this.queueWaitAvg 
                         : (this.selectedPercentile === 'p90' ? this.queueWaitP90 : this.queueWaitP95);

    // Ensure mapping strictly follows the rules
    let verifiedMode = this.selectedPercentile;
    if (verifiedMode === 'average' && (displayedValue === this.queueWaitP90 || displayedValue === this.queueWaitP95)) {
      console.error('MAPPING ERROR: Average mode is displaying P90 or P95 values');
    }
    if (verifiedMode === 'p90' && (displayedValue === this.queueWaitAvg || displayedValue === this.queueWaitP95)) {
      console.error('MAPPING ERROR: P90 mode is displaying AVG or P95 values');
    }
    if (verifiedMode === 'p95' && (displayedValue === this.queueWaitAvg || displayedValue === this.queueWaitP90)) {
      console.error('MAPPING ERROR: P95 mode is displaying AVG or P90 values');
    }

    console.log('--- QUEUE WAIT VALIDATION ---');
    console.log('Raw API Response (recentJobsData.rows):', rawApiResponse);
    
    // Requested temporary debug log format
    console.log('Queue Wait Validation', {
      queueAvg: this.queueWaitAvg,
      queueP90: this.queueWaitP90,
      queueP95: this.queueWaitP95,
      recentJobsCount: this.recentJobsData?.rows?.length || 0,
      selectedMode: this.selectedPercentile
    });

    console.log('Final value displayed in the Queue Wait card:', displayedValue);
    console.log('-----------------------------');
  }

  private syncTurnaroundTime(): void {
    const isAverageMode = this.isAverageModeSelected();
    const percentile = this.getPercentileValue();
    
    let queueValue = 0;
    if (isAverageMode) {
      queueValue = this.queueWaitAvgNumeric;
    } else if (percentile === 0.90) {
      queueValue = this.queueWaitP90Numeric;
    } else {
      queueValue = this.queueWaitP95Numeric;
    }

    const turnaroundSeconds = queueValue + this.totalP95Seconds;
    this.turnaroundTimeLabel = this.formatDuration(turnaroundSeconds).replace(/s$/, ' sec/page');
  }

  private syncQueueWaitTiming(): void {
    const rows = this.recentJobsData?.rows || [];
    const normalizedRows = this.normalizeRows(rows);

    const queueWaitValues = normalizedRows
      .filter((row) => this.pick(row, ['queue wait', 'p95 queue wait', 'wait time']) !== '')
      .map((row) => this.pickNumeric(row, ['queue wait', 'p95 queue wait', 'wait time']));

    if (!queueWaitValues.length) {
      this.hasQueueWaitData = false;
      this.queueWaitAvgNumeric = 0;
      this.queueWaitP90Numeric = 0;
      this.queueWaitP95Numeric = 0;
      this.queueWaitAvg = '0.0s';
      this.queueWaitP90 = '0.0s';
      this.queueWaitP95 = '0.0s';
      return;
    }

    this.hasQueueWaitData = true;
    this.queueWaitAvgNumeric = this.calculateAverage(queueWaitValues, queueWaitValues.length);
    this.queueWaitP90Numeric = this.calculatePercentile(queueWaitValues, 0.90);
    this.queueWaitP95Numeric = this.calculatePercentile(queueWaitValues, 0.95);

    this.queueWaitAvg = this.formatDuration(this.queueWaitAvgNumeric);
    this.queueWaitP90 = this.formatDuration(this.queueWaitP90Numeric);
    this.queueWaitP95 = this.formatDuration(this.queueWaitP95Numeric);
  }

  private syncStageTiming(): void {
    const rows = this.data?.rows || [];
    const normalizedRows = this.normalizeRows(rows);
    const headers = (this.data?.headers || []).slice();
    const isAverageMode = this.isAverageModeSelected();
    const percentile = this.getPercentileValue();
    const percentileLabel = isAverageMode ? 'Average' : this.getPercentileLabel(percentile);
    this.selectedPercentileLabel = percentileLabel;

    if (!normalizedRows.length) {
      this.stageNodes = [];
      this.totalP95Seconds = 0;
      this.totalP95Label = '0.00s';
      this.bottleneckShare = 0;
      // eslint-disable-next-line no-console
      console.log(`PNG ${percentileLabel}`, 0);
      // eslint-disable-next-line no-console
      console.log(`OCR ${percentileLabel}`, 0);
      // eslint-disable-next-line no-console
      console.log(`Text PDF ${percentileLabel}`, 0);
      // eslint-disable-next-line no-console
      console.log(`PDF Merge ${percentileLabel}`, 0);
      // eslint-disable-next-line no-console
      console.log(`Total ${percentileLabel}`, 0);
      // eslint-disable-next-line no-console
      console.log(`Total Pages`, 0);
      return;
    }

    const pngValues = normalizedRows.map((row) => this.pickNumeric(row, this.stageDefinitions[0].aliases));
    const ocrValues = normalizedRows.map((row) => this.pickNumeric(row, this.stageDefinitions[1].aliases));
    const textPdfValues = normalizedRows.map((row) => this.pickNumeric(row, this.stageDefinitions[2].aliases));
    const pdfMergeValues = normalizedRows.map((row) => this.pickNumeric(row, this.stageDefinitions[3].aliases));
    const totalValues = normalizedRows.map((row) => this.pickNumeric(row, this.stageDefinitions[4].aliases));
    const pagesOkValues = normalizedRows.map((row) => this.pickPagesOkNumerator(row));

    // eslint-disable-next-line no-console
    console.log('Stage Analytics Rows', rows);
    // eslint-disable-next-line no-console
    console.log('PNG Values', pngValues);
    // eslint-disable-next-line no-console
    console.log('OCR Values', ocrValues);
    // eslint-disable-next-line no-console
    console.log('Text PDF Values', textPdfValues);
    // eslint-disable-next-line no-console
    console.log('PDF Merge Values', pdfMergeValues);
    // eslint-disable-next-line no-console
    console.log('Total Values', totalValues);
    // eslint-disable-next-line no-console
    console.log('Pages OK Values', pagesOkValues);

    const stageValueSeries: Record<string, number[]> = {
      pngConv: pngValues,
      ocr: ocrValues,
      textPdf: textPdfValues,
      pdfMerge: pdfMergeValues,
      total: totalValues,
      pagesOk: pagesOkValues
    };

    const successfulPages = this.sumValues(stageValueSeries['pagesOk']);

    const getNormalizedValues = (values: number[]) => {
      return values.map((val, i) => {
        const pages = stageValueSeries['pagesOk'][i];
        return pages > 0 ? val / pages : 0;
      });
    };

    const pngValue = isAverageMode
      ? this.calculateAverage(stageValueSeries['pngConv'], successfulPages)
      : this.calculatePercentile(getNormalizedValues(stageValueSeries['pngConv']), percentile);
    const ocrValue = isAverageMode
      ? this.calculateAverage(stageValueSeries['ocr'], successfulPages)
      : this.calculatePercentile(getNormalizedValues(stageValueSeries['ocr']), percentile);
    const textPdfValue = isAverageMode
      ? this.calculateAverage(stageValueSeries['textPdf'], successfulPages)
      : this.calculatePercentile(getNormalizedValues(stageValueSeries['textPdf']), percentile);
    const pdfMergeValue = isAverageMode
      ? this.calculateAverage(stageValueSeries['pdfMerge'], successfulPages)
      : this.calculatePercentile(getNormalizedValues(stageValueSeries['pdfMerge']), percentile);
    const totalValue = isAverageMode
      ? this.calculateAverage(stageValueSeries['total'], successfulPages)
      : this.calculatePercentile(getNormalizedValues(stageValueSeries['total']), percentile);
    const stageValues: Record<string, number> = {
      pngConv: pngValue,
      ocr: ocrValue,
      textPdf: textPdfValue,
      pdfMerge: pdfMergeValue,
      total: totalValue,
      pagesOk: successfulPages
    };

    this.totalP95Seconds = totalValue;
    this.totalP95Label = this.formatDuration(this.totalP95Seconds).replace(/s$/, ' sec/page');

    const queueWaitSeconds = isAverageMode
      ? this.queueWaitAvgNumeric
      : (percentile >= 0.95 ? this.queueWaitP95Numeric : this.queueWaitP90Numeric);

    const turnaroundTimeSeconds = queueWaitSeconds + this.totalP95Seconds;
    this.turnaroundTimeLabel = this.formatDuration(turnaroundTimeSeconds).replace(/s$/, ' sec/page');

    // eslint-disable-next-line no-console
    console.log(`PNG ${percentileLabel}`, pngValue);
    // eslint-disable-next-line no-console
    console.log(`OCR ${percentileLabel}`, ocrValue);
    // eslint-disable-next-line no-console
    console.log(`Text PDF ${percentileLabel}`, textPdfValue);
    // eslint-disable-next-line no-console
    console.log(`PDF Merge ${percentileLabel}`, pdfMergeValue);
    // eslint-disable-next-line no-console
    console.log(`Total ${percentileLabel}`, totalValue);
    // eslint-disable-next-line no-console
    console.log(`Total Pages`, successfulPages);

    // Bottleneck is determined only from the four timing stages.
    const timelineKeys = ['pngConv', 'ocr', 'textPdf', 'pdfMerge'];
    const bottleneckEntry = Object.entries(stageValues)
      .filter(([k]) => timelineKeys.includes(k))
      .sort((left, right) => right[1] - left[1])[0];
    const bottleneckValue = bottleneckEntry?.[1] || 0;
    this.bottleneckShare = this.totalP95Seconds ? (bottleneckValue / this.totalP95Seconds) * 100 : 0;

    // Map visible header names to stage labels (use dataset headers when possible)
    const headerLabelMap: Record<string, string> = {};

    const findHeader = (aliases: string[]) => {
      const normalizedAliases = aliases.map((a) => this.normalizeKey(a));
      return headers.find((h) => normalizedAliases.includes(this.normalizeKey(h))) || '';
    };

    headerLabelMap['pngConv'] = findHeader(this.stageDefinitions[0].aliases) || this.stageDefinitions[0].label;
    headerLabelMap['ocr'] = findHeader(this.stageDefinitions[1].aliases) || this.stageDefinitions[1].label;
    headerLabelMap['textPdf'] = findHeader(this.stageDefinitions[2].aliases) || this.stageDefinitions[2].label;
    headerLabelMap['pdfMerge'] = findHeader(this.stageDefinitions[3].aliases) || this.stageDefinitions[3].label;
    headerLabelMap['total'] = findHeader(this.stageDefinitions[4].aliases) || this.stageDefinitions[4].label;
    headerLabelMap['pagesOk'] = findHeader(this.stageDefinitions[5].aliases) || this.stageDefinitions[5].label;

    this.stageNodes = this.stageDefinitions.map((definition) => {
      const valueSeconds = stageValues[definition.key] || 0;

      const isPagesOk = definition.key === 'pagesOk';
      const baseLabel = headerLabelMap[definition.key] || definition.label;
      const displayLabel = isPagesOk
        ? 'Total Pages'
        : isAverageMode
          ? `Average ${definition.label} Time`
          : `${baseLabel} ${percentileLabel}`;

      const rawValueLabel = isPagesOk ? this.formatPlainNumber(valueSeconds) : this.formatDuration(valueSeconds);
      const displayValueLabel = isPagesOk ? rawValueLabel : rawValueLabel.replace(/s$/, ' sec/page');

      return {
        ...definition,
        label: displayLabel,
        valueSeconds,
        valueLabel: displayValueLabel,
        share: isPagesOk ? 0 : this.totalP95Seconds ? (valueSeconds / this.totalP95Seconds) * 100 : 0,
        isBottleneck: definition.key === bottleneckEntry?.[0]
      } as StageNodeViewModel;
    });

    this.logDashboardRefresh();
  }

  private normalizeRows(rows: Array<{ [key: string]: string }>): Record<string, string>[] {
    return rows.map((row) => {
      const normalized: Record<string, string> = {};

      Object.entries(row).forEach(([key, value]) => {
        normalized[this.normalizeKey(key)] = String(value ?? '').trim();
      });

      return normalized;
    });
  }

  private calculatePercentile(values: number[], percentile: number): number {
    if (!values.length) {
      return 0;
    }

    const sorted = [...values].sort((left, right) => left - right);
    const index = (sorted.length - 1) * percentile;
    const lower = Math.floor(index);
    const upper = Math.ceil(index);

    if (lower === upper) {
      return sorted[lower];
    }

    return sorted[lower] + (index - lower) * (sorted[upper] - sorted[lower]);
  }

  private calculateAverage(values: number[], successfulPages: number): number {
    if (!values.length || successfulPages <= 0) {
      return 0;
    }

    return this.sumValues(values) / successfulPages;
  }

  private sumValues(values: number[]): number {
    return values.reduce((sum, value) => sum + (Number.isFinite(value) ? value : 0), 0);
  }

  private isAverageModeSelected(): boolean {
    return this.selectedPercentile === 'average';
  }

  private getPercentileValue(): number {
    if (this.selectedPercentile === 'p90') {
      return 0.9;
    }

    return 0.95;
  }

  private getPercentileLabel(percentile: number): string {
    return percentile >= 0.95 ? 'P95' : 'P90';
  }

  private pickNumeric(row: Record<string, string>, aliases: string[]): number {
    const value = this.pick(row, aliases);
    const numeric = this.parseDuration(String(value ?? ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private pickPagesOkNumerator(row: Record<string, string>): number {
    const value = this.pick(row, ['pages ok', 'pagesok', 'pages_ok', 'pages']);
    if (!value) {
      return 0;
    }

    const numerator = String(value).split('/')[0].trim();
    const numeric = Number(numerator.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private formatPlainNumber(value: number): string {
    if (!Number.isFinite(value) || value <= 0) {
      return '0';
    }

    return Number(value.toFixed(2)).toString();
  }

  private pick(row: Record<string, string>, aliases: string[]): string {
    const normalizedAliases = aliases.map((alias) => this.normalizeKey(alias));

    for (const alias of normalizedAliases) {
      if (row[alias]) {
        return row[alias];
      }
    }

    for (const [key, value] of Object.entries(row)) {
      if (normalizedAliases.some((alias) => key.includes(alias) || alias.includes(key))) {
        return value;
      }
    }

    return '';
  }

  private normalizeKey(value: string): string {
    return (value || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, ' ')
      .trim()
      .replace(/\s+/g, ' ');
  }

  private parseDuration(value: string): number {
    if (!value) {
      return 0;
    }

    const text = value.trim().toLowerCase();
    const minuteMatch = text.match(/(\d+(?:\.\d+)?)\s*m/);
    const secondMatch = text.match(/(\d+(?:\.\d+)?)\s*s/);

    if (minuteMatch || secondMatch) {
      const minutes = Number(minuteMatch?.[1] || '0');
      const seconds = Number(secondMatch?.[1] || '0');
      return (Number.isFinite(minutes) ? minutes * 60 : 0) + (Number.isFinite(seconds) ? seconds : 0);
    }

    const millisecondsMatch = text.match(/(\d+(?:\.\d+)?)\s*ms/);
    if (millisecondsMatch) {
      return Number(millisecondsMatch[1]) / 1000;
    }

    const numeric = Number(text.replace(/[^0-9.\-]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
  }

  private formatDuration(seconds: number): string {
    if (!Number.isFinite(seconds) || seconds <= 0) {
      return '0.00s';
    }

    if (seconds >= 60) {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = Math.round(seconds - minutes * 60);
      return `${minutes}m ${remainingSeconds}s`;
    }

    const text = seconds.toFixed(seconds < 10 ? 2 : 1).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
    return `${text}s`;
  }
}