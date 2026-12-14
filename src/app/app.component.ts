import { Component, OnInit } from '@angular/core';
import { Router, NavigationEnd } from '@angular/router';
import { filter } from 'rxjs/operators';

@Component({
  selector: 'app-root',
  templateUrl: './app.component.html',
  styleUrls: ['./app.component.css']
})
export class AppComponent implements OnInit {
  currentSection: 'overview' | 'recent' | 'instances' | 'stage' | 'queue' | 'reports' = 'overview';
  isSidebarCollapsed = false;

  private readonly sidebarStorageKey = 'ocr-dashboard.sidebarCollapsed';

  constructor(private router: Router) {
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd)).subscribe(() => {
      this.setCurrentSectionFromUrl(this.router.url);
    });
  }

  ngOnInit(): void {
    this.setCurrentSectionFromUrl(this.router.url);
    this.isSidebarCollapsed = this.readCollapsedState();
  }

  navigateTo(view: 'overview' | 'recent' | 'instances' | 'stage' | 'queue' | 'reports'): void {
    if (view === 'reports') {
      this.router.navigate(['/reports']);
      return;
    }

    this.router.navigate(['/dashboard'], { queryParams: { view } });
  }

  toggleSidebar(): void {
    this.isSidebarCollapsed = !this.isSidebarCollapsed;

    try {
      localStorage.setItem(this.sidebarStorageKey, String(this.isSidebarCollapsed));
    } catch {
      // Ignore storage failures and keep the current in-memory state.
    }
  }

  private setCurrentSectionFromUrl(url: string): void {
    if (/^\/reports(?:\/?|\?|$)/i.test(url)) {
      this.currentSection = 'reports';
      return;
    }

    const tree = this.router.parseUrl(url);
    this.currentSection = (tree.queryParams['view'] as typeof this.currentSection) || 'overview';
  }

  private readCollapsedState(): boolean {
    try {
      return localStorage.getItem(this.sidebarStorageKey) === 'true';
    } catch {
      return false;
    }
  }
}
