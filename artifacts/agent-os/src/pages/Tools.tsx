import { useListTools } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, Badge } from '@/components/ui';
import { Server, Wrench, Code2, Clock } from 'lucide-react';
import { formatDate } from '@/lib/utils';
import { useState } from 'react';

export default function Tools() {
  const { data: tools, isLoading } = useListTools();
  const [expandedTool, setExpandedTool] = useState<number | null>(null);

  return (
    <div className="flex-1 overflow-y-auto p-8 bg-background">
      <div className="max-w-6xl mx-auto space-y-8">

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground">Tool Registry</h1>
            <p className="text-muted-foreground mt-1">Persistent capabilities created by agents.</p>
          </div>
        </div>

        {/* MCP Info Banner */}
        <div className="bg-primary/10 border border-primary/20 rounded-lg p-5 flex items-start gap-4">
          <div className="bg-primary text-primary-foreground p-2 rounded-md shrink-0">
            <Server className="h-5 w-5" />
          </div>
          <div>
            <h3 className="font-semibold text-primary mb-1">MCP Endpoint Active</h3>
            <p className="text-sm text-foreground/80 leading-relaxed max-w-3xl">
              This registry is exposed as a standard Model Context Protocol (MCP) server. External AI assistants and clients can connect and utilize these dynamically generated tools at <code className="bg-background/50 px-1.5 py-0.5 rounded text-primary font-mono text-xs">POST /api/mcp</code>. Supported JSON-RPC methods: <code className="font-mono text-xs">tools/list</code>, <code className="font-mono text-xs">tools/call</code>.
            </p>
          </div>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">Loading tools...</div>
        ) : tools?.length === 0 ? (
          <div className="text-center py-20 border border-dashed rounded-lg bg-card/50">
            <Wrench className="h-10 w-10 text-muted-foreground mx-auto mb-4 opacity-50" />
            <h3 className="text-lg font-medium text-foreground">No tools generated yet</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto mt-2">Agents will automatically write and persist code here when they encounter problems requiring reusable logic.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {tools?.map(tool => (
              <Card
                key={tool.id}
                className="flex flex-col cursor-pointer transition-all hover:border-primary/40 hover:shadow-md"
                onClick={() => setExpandedTool(expandedTool === tool.id ? null : tool.id)}
              >
                <CardHeader className="p-5 pb-4">
                  <div className="flex justify-between items-start gap-4 mb-2">
                    <CardTitle className="font-mono text-base break-all text-primary">{tool.name}</CardTitle>
                    <Badge variant="secondary" className="font-mono shrink-0">{tool.usageCount} uses</Badge>
                  </div>
                  <CardDescription className="text-sm line-clamp-2 min-h-[40px]">{tool.description}</CardDescription>
                </CardHeader>

                {expandedTool === tool.id && (
                  <CardContent className="p-5 pt-0 flex-1 flex flex-col gap-4 border-t border-border mt-2 bg-muted/20">
                    <div className="pt-4 space-y-3">
                      <div>
                        <div className="text-xs font-semibold text-muted-foreground mb-1 uppercase tracking-wider">Input Schema</div>
                        <pre className="bg-card border border-border p-3 rounded-md text-[10px] font-mono overflow-x-auto text-foreground/80 max-h-32">
                          {JSON.stringify(tool.inputSchema, null, 2)}
                        </pre>
                      </div>
                      {tool.code && (
                        <div>
                          <div className="text-xs font-semibold text-muted-foreground mb-1 flex items-center gap-1 uppercase tracking-wider">
                            <Code2 className="h-3 w-3" /> Implementation
                          </div>
                          <pre className="bg-card border border-border p-3 rounded-md text-[10px] font-mono overflow-x-auto text-primary/80 max-h-48">
                            {tool.code}
                          </pre>
                        </div>
                      )}
                    </div>
                  </CardContent>
                )}

                <div className="mt-auto p-4 pt-0 text-[10px] text-muted-foreground flex justify-between items-center bg-card rounded-b-md">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    {tool.lastUsedAt ? formatDate(tool.lastUsedAt) : 'Never used'}
                  </span>
                  {tool.createdByAgent && <span>By: {tool.createdByAgent}</span>}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
