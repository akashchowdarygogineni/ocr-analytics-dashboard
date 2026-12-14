import { HttpClient, HttpParams } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';

import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class ApiService {
  constructor(private http: HttpClient) {}

  // options: when omitted, preserve previous default behavior (include environment defaults)
  // when provided, only include keys present in the options object (this allows testing combos)
  getOcrDashboard(options?: {
    window?: string;
    jobs?: number;
    instances?: number;
    file_id?: string | number;
    hours?: number;
    start_dt?: string;
    end_dt?: string;
    organization?: string;
    server?: string;
  }): Observable<string> {
    let params = new HttpParams()
      .set('key', '45678#$!%@!%@*@GJGHJ');

    if (!options) {
      // preserve legacy defaults when caller doesn't provide options
      params = params.set('jobs', environment.jobs.toString()).set('instances', environment.instances.toString());
    } else {
      if (options.jobs !== undefined && options.jobs !== null) {
        params = params.set('jobs', options.jobs.toString());
      }
      if (options.instances !== undefined && options.instances !== null) {
        params = params.set('instances', options.instances.toString());
      }
      if (options.window) {
        params = params.set('window', options.window);
      }
      if (options.file_id !== undefined && options.file_id !== null) {
        params = params.set('file_id', options.file_id.toString());
      }
      if (options.hours !== undefined && options.hours !== null) {
        params = params.set('hours', options.hours.toString());
      }
      if (options.start_dt) {
        params = params.set('start_dt', options.start_dt);
      }
      if (options.end_dt) {
        params = params.set('end_dt', options.end_dt);
      }
      if (options.organization) {
        params = params.set('organization', options.organization);
      }
      if (options.server) {
        params = params.set('server', options.server);
      }
    }

    const url = 'https://stgusbeprv.web.moocpedia.com/dashboard/ocr-report/' + (params.keys().length ? `?${params.toString()}` : '');
    // Temporary logging for testing purposes (will show the exact generated API URL)
    // Remove when tests are complete.
    // eslint-disable-next-line no-console
    console.log('ApiService.getOcrDashboard URL:', url);

    // User-requested log to check filter payload
    console.log('Filter Payload:', options);

    return this.http.get('https://stgusbeprv.web.moocpedia.com/dashboard/ocr-report/', {
      params,
      responseType: 'text'
    }).pipe(
      tap((response) => {
        // Temporary logging for runtime verification; remove after debugging.
        // eslint-disable-next-line no-console
        console.log('Queue Health API Response', response);
      })
    );
  }
}
