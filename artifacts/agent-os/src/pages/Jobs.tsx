import { useListJobs, getListJobsQueryKey } from '@workspace/api-client-react';
import { Link } from 'wouter';
import { Card, CardContent } from '@/components/ui';
import { JobStatusBadge } from '@/components/StatusBadges';
import { formatDate } from '@/lib/utils';
import { Loader2, Search, Bot } from 'lucide-react';
import { useState } from 'react';

export default function Jobs() {
  const { data: jobs, isLoading } = useListJobs({ query: { refetchInterval: 5000, queryKey: getListJobsQueryKey() } });
  const [filter, setFilter] = useState('');

  const filteredJobs = jobs?.filter(job =>
    (job.title?.toLowerCase().includes(filter.toLowerCase()) ||
     job.request.toLowerCase().includes(filter.toLowerCase()) ||
     job.status.toLowerCase().includes(filter.toLowerCase()))
  );

  return (
    <div className="flex-1 overflow-y-auto p-8 bg-background">
      <div className="max-w-6xl mx-auto space-y-6">

        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">All Operations</h1>
            <p className="text-muted-foreground mt-1">Complete history of dispatched jobs.</p>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Filter jobs..."
              className="flex h-10 w-full rounded-md border border-input bg-card pl-10 pr-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={filter}
              onChange={e => setFilter(e.target.value)}
            />
          </div>
        </div>

        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead className="text-xs text-muted-foreground uppercase bg-muted/50 border-b border-border">
                <tr>
                  <th className="px-6 py-4 font-medium">ID / Objective</th>
                  <th className="px-6 py-4 font-medium">Status</th>
                  <th className="px-6 py-4 font-medium text-center">Agents</th>
                  <th className="px-6 py-4 font-medium">Started</th>
                  <th className="px-6 py-4 font-medium">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                      <Loader2 className="h-5 w-5 animate-spin inline mr-2" /> Loading...
                    </td>
                  </tr>
                ) : filteredJobs?.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-6 py-8 text-center text-muted-foreground">
                      No jobs found matching criteria.
                    </td>
                  </tr>
                ) : (
                  filteredJobs?.map(job => (
                    <tr key={job.id} className="bg-card hover:bg-muted/30 transition-colors group">
                      <td className="px-6 py-4">
                        <Link href={`/jobs/${job.id}`} className="block">
                          <div className="font-semibold text-foreground group-hover:text-primary transition-colors line-clamp-1">{job.title || "Untitled Job"}</div>
                          <div className="text-muted-foreground text-xs line-clamp-1 mt-1">{job.request}</div>
                        </Link>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <JobStatusBadge status={job.status} />
                      </td>
                      <td className="px-6 py-4 text-center">
                        {job.agentCount !== undefined && job.agentCount !== null ? (
                          <div className="inline-flex items-center justify-center gap-1.5 px-2 py-1 rounded-md bg-secondary text-secondary-foreground text-xs font-mono font-medium">
                            <Bot className="h-3 w-3" />
                            {job.agentCount}
                          </div>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-muted-foreground">
                        {formatDate(job.createdAt)}
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap text-muted-foreground font-mono text-xs">
                        {job.completedAt ? (
                          <span>
                            {Math.max(1, Math.round((new Date(job.completedAt).getTime() - new Date(job.createdAt).getTime()) / 1000))}s
                          </span>
                        ) : (
                          <span className="flex items-center gap-1.5">
                            <span className="relative flex h-2 w-2">
                              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-75"></span>
                              <span className="relative inline-flex rounded-full h-2 w-2 bg-primary"></span>
                            </span>
                            Active
                          </span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
