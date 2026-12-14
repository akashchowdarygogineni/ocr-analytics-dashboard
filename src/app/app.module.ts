import { NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { HttpClientModule } from '@angular/common/http';
import { FormsModule } from '@angular/forms';

import { AppRoutingModule } from './app-routing.module';
import { AppComponent } from './app.component';
import { DashboardComponent } from './dashboard/dashboard.component';
import { InstancesWidgetComponent } from './dashboard/instances-widget.component';
import { QueueHealthWidgetComponent } from './dashboard/queue-health-widget.component';
import { RecentJobsWidgetComponent } from './dashboard/recent-jobs-widget.component';
import { StageAnalyticsCardComponent } from './dashboard/stage-analytics-card.component';
import { StageTimingFlowComponent } from './dashboard/stage-timing-flow.component';
import { ReactiveFormsModule } from '@angular/forms';
import { AzureCostAnalyticsComponent } from './dashboard/azure-cost-analytics/azure-cost-analytics.component';
import { WaitingTimeTrendComponent } from './dashboard/waiting-time-trend/waiting-time-trend.component';
import { ReportsComponent } from './reports/reports.component';
@NgModule({
  declarations: [AppComponent, DashboardComponent, InstancesWidgetComponent, QueueHealthWidgetComponent, RecentJobsWidgetComponent, StageAnalyticsCardComponent, StageTimingFlowComponent, AzureCostAnalyticsComponent, WaitingTimeTrendComponent, ReportsComponent],
  imports: [BrowserModule, HttpClientModule, AppRoutingModule, FormsModule, ReactiveFormsModule],
  providers: [],
  bootstrap: [AppComponent]
})
export class AppModule {}
