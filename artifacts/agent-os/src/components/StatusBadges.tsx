import { Badge } from "./ui";
import { type JobStatus, type AgentStatus } from "@workspace/api-client-react";

export function JobStatusBadge({ status }: { status: JobStatus | undefined }) {
  if (!status) return null;

  const map: Record<JobStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" | "success" | "warning" }> = {
    pending: { label: "Pending", variant: "secondary" },
    analyzing: { label: "Analyzing", variant: "warning" },
    running: { label: "Running", variant: "default" },
    summarizing: { label: "Summarizing", variant: "warning" },
    completed: { label: "Completed", variant: "success" },
    failed: { label: "Failed", variant: "destructive" },
  };

  const config = map[status] || { label: status, variant: "outline" };

  return <Badge variant={config.variant} className="capitalize">{config.label}</Badge>;
}

export function AgentStatusBadge({ status }: { status: AgentStatus | undefined }) {
  if (!status) return null;

  const map: Record<AgentStatus, { label: string; variant: "default" | "secondary" | "destructive" | "outline" | "success" | "warning" }> = {
    spawned: { label: "Spawned", variant: "secondary" },
    working: { label: "Working", variant: "default" },
    reporting: { label: "Reporting", variant: "warning" },
    terminated: { label: "Terminated", variant: "outline" },
    failed: { label: "Failed", variant: "destructive" },
  };

  const config = map[status] || { label: status, variant: "outline" };

  return <Badge variant={config.variant} className="capitalize">{config.label}</Badge>;
}
