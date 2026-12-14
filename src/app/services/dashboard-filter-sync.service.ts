import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

export interface DashboardFilters {
  days: number | null;
  startDt: string;
  endDt: string;
  file_id?: string | number;
  jobs?: number;
  instances?: number;
  organization?: string;
  hours?: number;
}

@Injectable({
  providedIn: 'root'
})
export class DashboardFilterSyncService {
  private syncSubject = new BehaviorSubject<DashboardFilters | null>(null);
  sync$ = this.syncSubject.asObservable();

  private syncBackSubject = new BehaviorSubject<DashboardFilters | null>(null);
  syncBack$ = this.syncBackSubject.asObservable();

  updateFilters(filters: DashboardFilters) {
    this.syncSubject.next(filters);
  }

  updateTopFilters(filters: DashboardFilters) {
    this.syncBackSubject.next(filters);
  }
}
