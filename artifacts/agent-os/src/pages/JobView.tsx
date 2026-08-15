import { useParams } from 'wouter';
import { useGetJob, useListJobAgents, useListJobSteps, getGetJobQueryKey, getListJobAgentsQueryKey, getListJobStepsQueryKey } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent, Badge } from '@/components/ui';
import { JobStatusBadge, AgentStatusBadge } from '@/components/StatusBadges';
import { StepFeed } from '@/components/StepFeed';
import { formatDate } from '@/lib/utils';
import { Loader2, AlertCircle, Bot, Activity, BrainCircuit, CheckCircle2, ChevronRight } from 'lucide-react';

export default function JobView() {
  const params = useParams<{ id: string }>();
  const jobId = parseInt(params.id || '0', 10);

  // Poll job state while active
  const { data: job, isLoading: isJobLoading } = useGetJob(jobId, {
    query: {
      enabled: !!jobId,
      queryKey: getGetJobQueryKey(jobId),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        return status && ['pending', 'analyzing', 'running', 'summarizing'].includes(status) ? 1500 : false;
      }
    }
  });

  // Poll agents while job active
  const isJobActive = job?.status && ['pending', 'analyzing', 'running', 'summarizing'].includes(job.status);

  const { data: agents } = useListJobAgents(jobId, {
    query: {
      enabled: !!jobId,
      queryKey: getListJobAgentsQueryKey(jobId),
      refetchInterval: isJobActive ? 1500 : false
    }
  });

  // Poll steps while job active
  const { data: steps } = useListJobSteps(jobId, {
    query: {
      enabled: !!jobId,
      queryKey: getListJobStepsQueryKey(jobId),
      refetchInterval: isJobActive ? 1500 : false
    }
  });

  if (isJobLoading && !job) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4 text-primary">
          <Loader2 className="h-8 w-8 animate-spin" />
          <span className="font-mono text-sm font-medium tracking-widest uppercase">Connecting to operation floor...</span>
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex-1 flex items-center justify-center bg-background text-destructive">
        <AlertCircle className="h-6 w-6 mr-2" />
        <span>Job not found</span>
      </div>
    );
  }

  return (
    <div className="flex-1 flex flex-col h-full bg-background overflow-hidden">

      {/* Top Header - Fixed */}
      <div className="shrink-0 border-b border-border bg-card p-6 shadow-sm z-10">
        <div className="max-w-[1600px] mx-auto flex flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex-1">
              <div className="flex items-center gap-3 mb-1">
                <span className="text-muted-foreground font-mono text-xs">JOB #{job.id}</span>
                <ChevronRight className="h-3 w-3 text-muted-foreground" />
                <JobStatusBadge status={job.status} />
                {job.completedAt && (
                  <span className="text-muted-foreground font-mono text-xs ml-2">
                    Completed: {formatDate(job.completedAt)}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-bold text-foreground mt-2 line-clamp-1">{job.title || "Pending Analysis..."}</h1>
              <p className="text-sm text-muted-foreground mt-2 max-w-4xl">{job.request}</p>
            </div>

            <div className="shrink-0 flex items-center gap-6 bg-muted/30 px-6 py-3 rounded-lg border border-border">
              <div className="flex flex-col items-center">
                <span className="text-xs text-muted-foreground uppercase font-bold tracking-wider mb-1">Agents</span>
                <span className="text-2xl font-mono font-semibold text-primary">{job.agentCount || 0}</span>
              </div>
              <div className="w-px h-10 bg-border"></div>
              <div className="flex flex-col items-center">
                <span className="text-xs text-muted-foreground uppercase font-bold tracking-wider mb-1">Steps</span>
                <span className="text-2xl font-mono font-semibold text-foreground">{steps?.length || 0}</span>
              </div>
            </div>
          </div>

          {job.error && (
            <div className="bg-destructive/10 border border-destructive/30 text-destructive p-3 rounded-md text-sm flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <div className="font-mono">{job.error}</div>
            </div>
          )}

          {job.summary && (
            <div className="bg-success/10 border border-success/30 text-success-foreground p-4 rounded-md text-sm flex items-start gap-3 shadow-inner">
              <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-success" />
              <div>
                <h3 className="font-bold mb-1 text-success uppercase text-xs tracking-wider">Mission Accomplished - Final Summary</h3>
                <p className="leading-relaxed text-foreground/90">{job.summary}</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Content Area - Scrollable columns */}
      <div className="flex-1 overflow-hidden p-6 max-w-[1600px] w-full mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-full">

          {/* Left Column: Analysis & Roster */}
          <div className="lg:col-span-5 xl:col-span-4 flex flex-col gap-6 h-full overflow-y-auto pr-2 pb-6">

            {/* Manager Analysis */}
            <Card className="shrink-0 border-primary/20 shadow-sm bg-primary/[0.02]">
              <CardHeader className="py-4 border-b border-primary/10">
                <CardTitle className="text-sm flex items-center gap-2 text-primary">
                  <BrainCircuit className="h-4 w-4" /> Manager Analysis & Plan
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4">
                {job.managerAnalysis ? (
                  <div className="text-sm font-mono text-foreground/80 whitespace-pre-wrap leading-relaxed">
                    {job.managerAnalysis}
                  </div>
                ) : (
                  <div className="text-sm text-muted-foreground italic flex items-center gap-2">
                    <Loader2 className="h-3 w-3 animate-spin" /> Manager is formulating plan...
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Agent Roster */}
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between mb-3 shrink-0">
                <h3 className="text-sm font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                  <Bot className="h-4 w-4 text-muted-foreground" /> Active Roster
                </h3>
              </div>

              <div className="space-y-3 overflow-y-auto flex-1 pr-1">
                {!agents || agents.length === 0 ? (
                  <div className="text-sm text-muted-foreground italic p-4 border border-dashed rounded-md bg-card/50 text-center">
                    No agents spawned yet.
                  </div>
                ) : (
                  agents.map(agent => (
                    <Card key={agent.id} className={`overflow-hidden transition-all duration-300 ${agent.status === 'working' ? 'border-primary shadow-[0_0_10px_rgba(var(--primary),0.2)]' : ''}`}>
                      <div className={`h-1 w-full ${
                        agent.status === 'working' ? 'bg-primary animate-pulse' :
                        agent.status === 'terminated' ? 'bg-muted-foreground/30' :
                        agent.status === 'failed' ? 'bg-destructive' : 'bg-warning'
                      }`} />
                      <div className="p-3">
                        <div className="flex justify-between items-start gap-2 mb-2">
                          <div className="font-bold text-sm text-foreground flex items-center gap-2">
                            {agent.name}
                          </div>
                          <AgentStatusBadge status={agent.status} />
                        </div>
                        <div className="text-xs text-primary font-mono mb-2 py-1 px-2 bg-primary/10 rounded line-clamp-2">
                          {agent.role}
                        </div>

                        {agent.prompt && (
                          <div className="mb-3 text-[10px] text-muted-foreground font-mono leading-relaxed line-clamp-3 italic">
                            &quot;{agent.prompt}&quot;
                          </div>
                        )}

                        {agent.report && (
                          <div className="mt-3 bg-muted/50 p-2 rounded text-xs border border-border">
                            <span className="font-bold text-muted-foreground uppercase text-[10px] block mb-1">Final Report</span>
                            <div className="font-mono text-foreground/80 line-clamp-3">{agent.report}</div>
                          </div>
                        )}
                      </div>
                    </Card>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Right Column: Live Step Feed */}
          <div className="lg:col-span-7 xl:col-span-8 flex flex-col h-full bg-card rounded-lg border border-border shadow-sm overflow-hidden">
            <div className="shrink-0 bg-muted/50 border-b border-border py-3 px-4 flex items-center justify-between">
              <h3 className="text-sm font-bold uppercase tracking-wider flex items-center gap-2 text-foreground">
                <Activity className="h-4 w-4 text-primary" /> Live Operations Telemetry
              </h3>
              {isJobActive && (
                <div className="flex items-center gap-2 text-xs font-mono text-primary">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                  </span>
                  STREAMING
                </div>
              )}
            </div>

            <div className="flex-1 p-0 overflow-hidden bg-[#0D1117]">
              <StepFeed steps={steps} />
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}
