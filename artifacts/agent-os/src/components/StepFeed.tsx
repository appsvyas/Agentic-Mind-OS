import { Step } from '@workspace/api-client-react';
import { formatTimeOnly } from '@/lib/utils';
import { Wrench, Zap, Play, Terminal, Database, Check, AlertTriangle, FileText, Bot, Layers } from 'lucide-react';
import { useEffect, useRef } from 'react';

export function StepFeed({ steps }: { steps: Step[] | undefined }) {
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom on new steps
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [steps]);

  if (!steps || steps.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-sm text-muted-foreground/60 italic font-mono bg-card rounded-md border border-border">
        Awaiting telemetry...
      </div>
    );
  }

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto space-y-1 p-3 bg-[#0D1117] rounded-md border border-border font-mono text-[11px] md:text-xs">
      {steps.map((step) => {
        let Icon = Terminal;
        let colorClass = "text-slate-400";
        let bgClass = "";
        let contentClass = "text-slate-300";

        switch (step.kind) {
          case 'analysis':
          case 'plan':
            Icon = Layers;
            colorClass = "text-blue-400";
            contentClass = "text-blue-200/90";
            break;
          case 'spawn':
            Icon = Zap;
            colorClass = "text-purple-400";
            contentClass = "text-purple-300 font-semibold";
            bgClass = "bg-purple-500/10 border-l border-purple-500/50";
            break;
          case 'thought':
            Icon = Bot;
            colorClass = "text-slate-500";
            contentClass = "text-slate-400 italic";
            break;
          case 'tool_call':
            Icon = Wrench;
            colorClass = "text-cyan-400";
            contentClass = "text-cyan-200";
            bgClass = "bg-cyan-900/20";
            break;
          case 'tool_result':
            Icon = Check;
            colorClass = "text-emerald-400";
            contentClass = "text-emerald-200 truncate";
            break;
          case 'tool_created':
            Icon = Code2; // Wait, will use Terminal if not imported
            colorClass = "text-amber-400";
            contentClass = "text-amber-200 font-semibold";
            bgClass = "bg-amber-900/20 border-l border-amber-500/50";
            break;
          case 'kb_lookup':
          case 'kb_saved':
            Icon = Database;
            colorClass = "text-indigo-400";
            contentClass = "text-indigo-200";
            break;
          case 'report':
          case 'summary':
            Icon = FileText;
            colorClass = "text-emerald-400";
            contentClass = "text-emerald-100 font-medium";
            bgClass = "bg-emerald-900/20 border-l-2 border-emerald-500";
            break;
          case 'terminate':
            Icon = Play; // Actually Stop/PowerOff would be better but Play is generic enough or X
            colorClass = "text-slate-500";
            contentClass = "text-slate-400 line-through opacity-70";
            break;
          case 'error':
            Icon = AlertTriangle;
            colorClass = "text-red-400";
            contentClass = "text-red-200";
            bgClass = "bg-red-900/20 border-l border-red-500/50";
            break;
        }

        return (
          <div key={step.id} className={`flex gap-3 py-1.5 px-2 rounded-sm transition-colors hover:bg-white/5 ${bgClass}`}>
            <div className="shrink-0 w-[80px] text-slate-500 tabular-nums">
              {formatTimeOnly(step.createdAt)}
            </div>
            <div className={`shrink-0 w-24 truncate font-semibold flex items-center gap-1.5 ${step.actor === 'Manager' ? 'text-primary' : 'text-slate-300'}`}>
              <Icon className={`h-3 w-3 ${colorClass}`} />
              {step.actor}
            </div>
            <div className={`flex-1 break-words whitespace-pre-wrap ${contentClass}`}>
              {step.content}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Ensure Code2 is available, otherwise default to Terminal
import { Code2 } from 'lucide-react';
