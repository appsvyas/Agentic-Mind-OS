import { Link, useLocation } from 'wouter';
import { Activity, LayoutDashboard, Briefcase, Wrench, BookOpen } from 'lucide-react';
import { useHealthCheck } from '@workspace/api-client-react';

export function Shell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  const { data: health } = useHealthCheck();

  const links = [
    { href: '/', label: 'Dashboard', icon: LayoutDashboard },
    { href: '/jobs', label: 'Jobs', icon: Briefcase },
    { href: '/tools', label: 'Tools', icon: Wrench },
    { href: '/knowledge', label: 'Knowledge', icon: BookOpen },
  ];

  return (
    <div className="flex h-screen bg-background text-foreground font-sans overflow-hidden">
      <aside className="w-64 border-r border-border bg-card flex flex-col flex-shrink-0 z-10">
        <div className="h-16 flex items-center px-6 border-b border-border">
          <Link href="/" className="flex items-center gap-3 tracking-tight font-bold text-lg hover:opacity-80 transition-opacity">
            <div className="bg-primary p-1.5 rounded-md flex items-center justify-center">
              <Activity className="h-4 w-4 text-primary-foreground" />
            </div>
            <span>Agent OS</span>
          </Link>
        </div>

        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-1">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 px-2">Navigation</div>
          {links.map((link) => {
            const isActive = location === link.href || (link.href !== '/' && location.startsWith(link.href));
            return (
              <Link
                key={link.href}
                href={link.href}
                className={`flex items-center gap-3 px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'text-muted-foreground hover:bg-secondary hover:text-foreground'
                }`}
              >
                <link.icon className="h-4 w-4" />
                {link.label}
              </Link>
            );
          })}
        </div>

        <div className="p-4 border-t border-border mt-auto">
          <div className="flex items-center justify-between px-2">
            <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <div className="relative flex h-2 w-2">
                {health?.status === 'ok' ? (
                  <>
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-success"></span>
                  </>
                ) : (
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-destructive"></span>
                )}
              </div>
              Core System
            </div>
            <span className="text-[10px] text-muted-foreground/60 font-mono">v1.0.0</span>
          </div>
        </div>
      </aside>
      <main className="flex-1 flex flex-col h-full overflow-hidden relative">
        {children}
      </main>
    </div>
  );
}
