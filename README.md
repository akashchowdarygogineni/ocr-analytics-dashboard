# OCR Analytics Dashboard

An Angular single-page application for reviewing OCR job activity, processing-stage timing, queue metrics, and Azure cost data. It combines an OCR reporting feed with Azure cost analytics and provides interactive filters, charts, and browser-based exports.

> **Security notice:** `src/app/services/api.service.ts`, `src/app/services/azure-cost.service.ts`, and `src/app/reports/reports.service.ts` contain credential-like query values and fixed backend URLs; `proxy.conf.json` also has a fixed backend target. Their values are intentionally not reproduced here. Frontend credentials are visible to users and must not be treated as secrets. Do not publish or deploy this code for shared use until credentials have been rotated if necessary and API access is provided through an appropriately secured backend. Putting a value in `environment.ts` does not make it secret.

## Overview

OCR workflows produce operational records across jobs, workers, processing stages, and queues. This dashboard organizes available report data so users can inspect those records, compare processing timings, and view cost trends.

The OCR reporting integration returns **HTML/text**, which the Angular application parses into tables and chart inputs. Azure Cost Analytics uses a **JSON POST** response. The application refreshes when opened or when relevant filters are applied; it does not implement automatic real-time polling or streaming.

## Features

- **Overview Dashboard** — Summary cards, waiting-time trend, stage timing flow, and operational widgets. Some values are parsed or calculated from the returned report.
- **Recent Jobs** — Job/file identifiers, pages, file attributes, queue wait, processing time, OCR confidence, handler/server, dates, and local search/filter/pagination.
- **Instances** — Instance/type, first-seen value, pages/jobs processed, and server information, with local filters and pagination. The UI does not fetch a separate live instance health status.
- **Stage Timing Breakdown** — Per-job timing table plus an Average/P90/P95 stage flow and bottleneck calculation.
- **Queue Depth** — Ready, unacknowledged, and pages-per-minute series embedded in the OCR response, when present. The app does not directly call a RabbitMQ API.
- **Azure Cost Analytics** — Service costs, daily cost trend, date drill-down, and an OCR pages-processed overlay.
- **Advanced Filters** — Date range, hours/days, file ID, job/instance counts, and organization. Dashboard-level filters affect the OCR request; widget filters are applied locally.
- **CSV and Excel Exports** — CSV downloads for supported dashboard tables and an XLSX report summary. The XLSX export contains the aggregate preview row, not all raw report records.

The “System Healthy” and “All systems operational” labels are static UI text, not live health checks. No alerting API is implemented.

## Screenshots

No application screenshots were found in the project root, `src/assets/`, or a `screenshots/` directory when this README was prepared. Capture actual, sanitized browser screenshots and add them under `docs/screenshots/` before publishing. Do not include customer information, credentials, or internal URLs.

Suggested screens to capture:

1. Overview dashboard (summary cards and widgets)
2. Recent Jobs expanded view with filters
3. Instances view
4. Stage Timing Breakdown
5. Queue Depth chart
6. Azure Cost Analytics (including daily drill-down)
7. Reports page and XLSX preview

## Technology Stack

- Angular 18 (NgModule architecture)
- TypeScript 5.5
- RxJS 7.8
- Chart.js 4.4.3
- `xlsx` for spreadsheet export
- HTML and CSS
- Angular Router, HttpClient, template-driven forms, and reactive forms

## Application Architecture

```mermaid
flowchart LR
  Browser --> Shell[AppComponent]
  Shell --> Router[Angular Router]
  Router --> Dashboard[DashboardComponent]
  Router --> Reports[ReportsComponent]

  Dashboard --> ApiService[ApiService]
  ApiService -->|GET: HTML/text| OCR[OCR reporting backend]
  OCR --> Dashboard

  Dashboard --> Jobs[RecentJobsWidgetComponent]
  Dashboard --> Instances[InstancesWidgetComponent]
  Dashboard --> Stage[StageAnalyticsCardComponent]
  Dashboard --> Flow[StageTimingFlowComponent]
  Dashboard --> Queue[QueueHealthWidgetComponent]
  Dashboard --> Trend[WaitingTimeTrendComponent]
  Dashboard --> Cost[AzureCostAnalyticsComponent]

  Cost --> CostService[AzureCostService]
  CostService -->|POST: JSON| Azure[Azure cost backend]
  Dashboard -. filter sync .-> FilterSync[DashboardFilterSyncService]
  Cost -. filter sync .-> FilterSync

  Reports --> ReportsService[ReportsService]
  ReportsService -->|GET: HTML/text| OCR
```

The app bootstraps `AppModule` from `src/main.ts`. Routes are declared in `src/app/app-routing.module.ts`; dashboard sections use a `view` query parameter, while Reports is a separate route. Components are declared in `src/app/app.module.ts`, receive dashboard data through `@Input()`, and use local component state rather than a global state library.

### Project Structure

```text
.
├── angular.json
├── package.json
├── package-lock.json
├── proxy.conf.json
├── tsconfig.json
├── tsconfig.app.json
└── src/
    ├── main.ts
    ├── index.html
    ├── styles.css
    ├── environments/
    │   ├── environment.ts
    │   └── environment.prod.ts
    ├── assets/
    └── app/
        ├── app.module.ts
        ├── app-routing.module.ts
        ├── app.component.*
        ├── dashboard/
        │   ├── dashboard.component.*
        │   ├── recent-jobs-widget.component.*
        │   ├── instances-widget.component.*
        │   ├── queue-health-widget.component.*
        │   ├── stage-analytics-card.component.*
        │   ├── stage-analytics-widget.component.* (unused)
        │   ├── stage-timing-flow.component.*
        │   ├── azure-cost-analytics/
        │   └── waiting-time-trend/
        ├── models/
        │   └── azure-cost.model.ts
        ├── services/
        │   ├── api.service.ts
        │   ├── azure-cost.service.ts
        │   └── dashboard-filter-sync.service.ts
        └── reports/
            ├── reports.component.*
            └── reports.service.ts
```

### Main component and service map

| Area | Responsibility |
|---|---|
| `src/app/app.component.ts` | Sidebar and route-aware navigation |
| `src/app/dashboard/dashboard.component.ts` | OCR request, HTML/table parsing, top-level filters, summary mapping, child data |
| `src/app/dashboard/recent-jobs-widget.component.ts` | Recent-job table, local filters, sorting, pagination, CSV |
| `src/app/dashboard/instances-widget.component.ts` | Instance table, local filters, sorting, pagination, CSV |
| `src/app/dashboard/stage-analytics-card.component.ts` | Stage table, local filters, pagination, CSV |
| `src/app/dashboard/stage-timing-flow.component.ts` | Average/P90/P95 calculations and custom stage-flow visualization |
| `src/app/dashboard/queue-health-widget.component.ts` | Queue chart/table and CSV for available table rows |
| `src/app/dashboard/waiting-time-trend/waiting-time-trend.component.ts` | Queue-wait aggregation and bar chart |
| `src/app/dashboard/azure-cost-analytics/azure-cost-analytics.component.ts` | Azure filters, cost aggregation, charts, daily drill-down |
| `src/app/reports/reports.component.ts` | Report selection, summary view, XLSX download |
| `src/app/services/api.service.ts` | OCR report HTTP GET |
| `src/app/services/azure-cost.service.ts` | Azure cost HTTP POST |
| `src/app/services/dashboard-filter-sync.service.ts` | Dashboard/Azure filter synchronization |
| `src/app/reports/reports.service.ts` | Report GET and browser-side HTML parsing/aggregation |

`StageAnalyticsWidgetComponent` is present in the source tree but is not declared or used by the active dashboard; the active stage table is `StageAnalyticsCardComponent`.

## API Integrations

Internal hostnames, full endpoint URLs, and credential values are omitted. The audited source contains two unique endpoint/method combinations.

### OCR Reporting

- **Method:** `GET`
- **Route:** Configured OCR reporting route (host and route withheld)
- **Callers:** `ApiService.getOcrDashboard()` for dashboard data; `ReportsService.generateReport()` for report generation.
- **Request filters:** Window/days, hours, job count, instance count, file ID, start/end date, and organization. The Reports workflow also sends a source marker and organization-exclusion parameters.
- **Response:** Text/HTML containing report sections and tables; queue time series may be embedded as `qpts` and `lpts` JavaScript arrays.
- **Processing:** `DashboardComponent` parses table sections and graph data; `ReportsService` parses a report table and calculates summary values.

### Azure Cost Analytics

- **Method:** `POST`
- **Route:** Configured Azure cost route (host and route withheld)
- **Caller:** `AzureCostAnalyticsComponent` through `AzureCostService`.
- **Request:** JSON fields include grouping, timeframe, granularity, type, and optional date bounds; date query parameters may also be sent.
- **Response:** Expected JSON with optional total/currency and rows containing cost, service/resource grouping, and usage date.
- **Processing:** Costs are grouped for service summaries or by date for the trend chart. Daily OCR page counts are parsed separately and overlaid.

The daily cost helper delegates to the same Azure POST; it is not a separate endpoint. No other supporting API operation was found in the Angular app. The backend's actual schema, authorization, CORS policy, and parameter behavior must be confirmed with the API owner.

## Data Flow

1. Dashboard initialization or a top-level filter calls the OCR report service.
2. The response arrives as text/HTML; the dashboard parses report sections, tables, and optional queue chart arrays.
3. Structured rows are passed to widgets, where local search, filtering, sorting, pagination, and chart aggregation occur.
4. Azure Cost Analytics sends a JSON POST. Date filters synchronize with dashboard filters through `DashboardFilterSyncService`.
5. Reports requests OCR HTML for a selected period, aggregates rows in the browser, and provides an XLSX summary download.

## Chart.js

Chart.js 4.4.3 is used for:

- Queue Depth line chart: Ready, Unacked, and Pages/min datasets.
- Waiting Time Trend bar chart: total wait grouped by date, with unit selection.
- Azure service-cost doughnut chart.
- Azure daily cost line chart with a second series for OCR pages processed and a date drill-down.

The stage flow visualization is implemented with HTML/CSS, not Chart.js. Charts are configured as responsive; chart instances are destroyed when rebuilt or when their components are destroyed.

## Installation and Setup

### Requirements

Use a Node.js version supported by the locked Angular build tooling: `^18.19.1`, `^20.11.1`, or `>=22.0.0`. The project does not pin an exact Node or npm version.

```bash
git clone <repository-url>
cd <repository-directory>
npm ci
```

### Backend and environment configuration

`src/environments/environment.ts` and `environment.prod.ts` contain only build flags and default job/instance values; they do not configure API hosts. The Angular services currently contain fixed backend URLs and a credential-like query value. Neither should be published or treated as a safe configuration mechanism.

For a safe shared or production deployment:

- Have the backend/API owner provide approved development and production access.
- Keep credentials on a trusted server; do not place secrets in Angular environment files or the browser bundle.
- Prefer a same-origin backend/proxy that authenticates and authorizes requests, with server-side secrets and appropriate CORS controls.
- The existing `proxy.conf.json` is configured for `/api`, but the services use absolute URLs, so their requests bypass that development proxy.

The audit did not change endpoints or credentials. A local Angular server alone does not provide the backend configuration needed for API calls.

## Development and Production Builds

Commands verified against `package.json`:

```bash
npm start
npm run build
npm run watch
```

`npm start` runs `ng serve` with the configured development proxy. `npm run build` runs the Angular build; `angular.json` defaults to the optimized production configuration and writes to `dist/ocr-dashboard`. `npm run watch` builds in watch mode using the development configuration.

The production Angular build was verified during the source audit. No application test script or `*.spec.ts` suite was found; therefore, no test result is claimed. `@types/jasmine` being installed does not by itself establish a configured test runner.

## Live Application

https://analytics-dashboard-v1.netlify.app/dashboard

## Technical Contributions Represented in the Code

The codebase demonstrates an Angular NgModule SPA, OCR HTML parsing, dashboard filters and widgets, client-side stage/queue analysis, Azure cost charts, and browser-based CSV/XLSX exports. Source files alone cannot verify authorship, internship ownership, or individual contribution attribution. No measured 30% responsiveness improvement or independently verified 1,000+ record capacity is included in this README.

## Future Improvements

These are proposals, not existing features:

- Move credentials and privileged API access behind an authenticated backend.
- Replace HTML parsing with a documented, versioned JSON API contract.
- Add unit/component tests and integration tests using controlled API fixtures.
- Add server-side paging or virtual scrolling and benchmark representative data volumes.
- Establish repeatable before/after performance measurements.
- Implement real health/status and alert APIs if operational health reporting is required.
- Add input validation, CSV formula mitigation, structured error handling, and redacted logging.
- Document and automate staging/production deployment and dependency scanning.
