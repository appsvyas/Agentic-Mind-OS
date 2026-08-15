import { useState, useRef, useCallback } from 'react';
import { Link, useLocation } from 'wouter';
import { useCreateJob, useListJobs, useGetDashboardSummary, getListJobsQueryKey, getGetDashboardSummaryQueryKey } from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Card, CardHeader, CardTitle, CardContent, Button, Textarea, Badge } from '@/components/ui';
import { JobStatusBadge } from '@/components/StatusBadges';
import { formatDate } from '@/lib/utils';
import { Activity, CheckCircle2, AlertCircle, Bot, Wrench, Sparkles, Send, PlayCircle, Loader2 } from 'lucide-react';

export default function Dashboard() {
  const [request, setRequest] = useState('');
  const createJob = useCreateJob();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();

  const { data: summary, isLoading: isSummaryLoading } = useGetDashboardSummary({ query: { refetchInterval: 5000, queryKey: getGetDashboardSummaryQueryKey() } });
  const { data: jobs, isLoading: isJobsLoading } = useListJobs({ query: { refetchInterval: 5000, queryKey: getListJobsQueryKey() } });

  const mutateFnRef = useRef(createJob.mutate);
  mutateFnRef.current = createJob.mutate;

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    if (!request.trim()) return;

    mutateFnRef.current({ data: { request } }, {
      onSuccess: (job) => {
        queryClient.invalidateQueries({ queryKey: getListJobsQueryKey() });
        queryClient.invalidateQueries({ queryKey: getGetDashboardSummaryQueryKey() });
        toast.success('Job assigned to Manager');
        setLocation(`/jobs/${job.id}`);
      },
      onError: () => {
        toast.error('Failed to create job');
      }
    });
  }, [request, queryClient, setLocation]);

  return (
    <div className="flex-1 overflow-y-auto p-8 bg-background">
      <div className="max-w-6xl mx-auto space-y-8">

        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Mission Control</h1>
            <p className="text-muted-foreground mt-1">Command your autonomous workforce.</p>
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <Card className="bg-gradient-to-br from-card to-card/50">
            <CardContent className="p-6">
              <div className="flex items-center justify-between text-muted-foreground mb-4">
                <span className="text-sm font-medium">Active Jobs</span>
                <PlayCircle className="h-4 w-4 text-primary" />
              </div>
              <div className="text-3xl font-bold">{isSummaryLoading ? '-' : summary?.activeJobs || 0}</div>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-card to-card/50">
            <CardContent className="p-6">
              <div className="flex items-center justify-between text-muted-foreground mb-4">
                <span className="text-sm font-medium">Completed</span>
                <CheckCircle2 className="h-4 w-4 text-success" />
              </div>
              <div className="text-3xl font-bold">{isSummaryLoading ? '-' : summary?.completedJobs || 0}</div>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-card to-card/50">
            <CardContent className="p-6">
              <div className="flex items-center justify-between text-muted-foreground mb-4">
                <span className="text-sm font-medium">Total Agents Spawned</span>
                <Bot className="h-4 w-4 text-accent-foreground" />
              </div>
              <div className="text-3xl font-bold">{isSummaryLoading ? '-' : summary?.totalAgents || 0}</div>
            </CardContent>
          </Card>
          <Card className="bg-gradient-to-br from-card to-card/50">
            <CardContent className="p-6">
              <div className="flex items-center justify-between text-muted-foreground mb-4">
                <span className="text-sm font-medium">Tools Created</span>
                <Wrench className="h-4 w-4 text-warning" />
              </div>
              <div className="text-3xl font-bold">{isSummaryLoading ? '-' : summary?.totalTools || 0}</div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* New Job Form */}
          <Card className="lg:col-span-2 border-primary/20 shadow-md">
            <CardHeader className="bg-primary/5 border-b border-border/50">
              <CardTitle className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-primary" />
                Dispatch New Objective
              </CardTitle>
            </CardHeader>
            <CardContent className="p-6">
              <form onSubmit={handleSubmit} className="space-y-4">
                <Textarea
                  placeholder="Describe what needs to be done. The Manager agent will analyze this, formulate a plan, and spawn specialist agents to execute it..."
                  className="min-h-[140px] text-base resize-none font-sans"
                  value={request}
                  onChange={(e) => setRequest(e.target.value)}
                  disabled={createJob.isPending}
                />
                <div className="flex justify-end">
                  <Button type="submit" disabled={!request.trim() || createJob.isPending} size="lg" className="w-full sm:w-auto font-semibold">
                    {createJob.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                    Initiate Operations
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Recent Jobs */}
          <Card className="flex flex-col h-[400px]">
            <CardHeader className="py-4 border-b border-border">
              <CardTitle className="text-base flex items-center justify-between">
                <span>Recent Jobs</span>
                <Link href="/jobs" className="text-xs text-primary font-normal hover:underline">View All</Link>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0 flex-1 overflow-y-auto">
              {isJobsLoading ? (
                <div className="p-6 text-center text-sm text-muted-foreground flex items-center justify-center h-full">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading...
                </div>
              ) : jobs?.length === 0 ? (
                <div className="p-6 text-center text-sm text-muted-foreground h-full flex items-center justify-center">
                  No jobs dispatched yet.
                </div>
              ) : (
                <div className="divide-y divide-border">
                  {jobs?.slice(0, 10).map(job => (
                    <Link key={job.id} href={`/jobs/${job.id}`} className="block hover:bg-muted/50 transition-colors p-4">
                      <div className="flex justify-between items-start mb-2 gap-4">
                        <div className="font-medium text-sm line-clamp-1">{job.title || job.request}</div>
                        <JobStatusBadge status={job.status} />
                      </div>
                      <div className="flex items-center justify-between text-xs text-muted-foreground font-mono">
                        <span>ID: #{job.id}</span>
                        <span>{formatDate(job.createdAt)}</span>
                      </div>
                    </Link>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

      </div>
    </div>
  );
}
