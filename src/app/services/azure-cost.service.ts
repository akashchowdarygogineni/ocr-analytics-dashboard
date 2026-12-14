import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Observable, throwError, TimeoutError, of } from 'rxjs';
import { catchError, map, tap, timeout, retry } from 'rxjs/operators';
import { AzureCostRequest, AzureCostResponse } from '../models/azure-cost.model';
import { environment } from '../../environments/environment';

@Injectable({
  providedIn: 'root'
})
export class AzureCostService {
  private apiUrl = 'https://stgusbeprv.web.moocpedia.com/dashboard/azure-cost/';

  constructor(private http: HttpClient) { }

  getCostData(request: AzureCostRequest, extraParams?: Record<string, any>): Observable<AzureCostResponse> {
    const headers = new HttpHeaders({
      'Content-Type': 'application/json'
    });
    
    const startTime = Date.now();
    const payloadStr = JSON.stringify(request);
    const payloadSize = new Blob([payloadStr]).size;
    
    let params = new HttpParams().set('key', '45678#$!%@!%@*@GJGHJ');
    if (extraParams) {
      Object.keys(extraParams).forEach(key => {
        if (extraParams[key] !== undefined && extraParams[key] !== null && extraParams[key] !== '') {
          params = params.set(key, extraParams[key]);
        }
      });
    }
    const urlWithParams = `${this.apiUrl}?${params.toString()}`;
    
    console.log('[AzureCost API] Request Start', {
      method: 'POST',
      url: urlWithParams,
      payload: request,
      payloadSizeBytes: payloadSize,
      startTime: new Date(startTime).toISOString()
    });

    return this.http.post<AzureCostResponse>(this.apiUrl, request, { headers, params }).pipe(
      retry(2),
      timeout(30000),
      tap(response => {
        const endTime = Date.now();
        const durationMs = endTime - startTime;
        console.log('[AzureCost API] Request Success', {
          durationMs,
          responseSize: JSON.stringify(response).length,
          response
        });
      }),
      catchError(error => {
        console.error('Azure Cost API Error:', error);
        return of([] as any);
      })
    );
  }

  getDailyCostTrend(from: string, to: string): Observable<AzureCostResponse> {
    const request: AzureCostRequest = {
      from,
      to,
      type: 'ActualCost',
      granularity: 'Daily',
      grouping: ['ServiceName']
    };
    return this.getCostData(request);
  }
}
