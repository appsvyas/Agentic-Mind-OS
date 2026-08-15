import { useListKnowledge } from '@workspace/api-client-react';
import { Card, CardHeader, CardTitle, CardContent, Badge } from '@/components/ui';
import { Search, BookOpen, Tag } from 'lucide-react';
import { useState, useEffect } from 'react';
import { formatDate } from '@/lib/utils';
import { Link } from 'wouter';

export default function Knowledge() {
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: entries, isLoading } = useListKnowledge(
    debouncedSearch ? { q: debouncedSearch } : undefined
  );

  return (
    <div className="flex-1 overflow-y-auto p-8 bg-background">
      <div className="max-w-4xl mx-auto space-y-8">

        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-6">
          <div>
            <h1 className="text-3xl font-bold tracking-tight text-foreground flex items-center gap-3">
              <BookOpen className="h-8 w-8 text-primary" />
              Organizational Knowledge
            </h1>
            <p className="text-muted-foreground mt-1">Distilled lessons and context automatically extracted from completed jobs.</p>
          </div>

          <div className="relative w-full sm:w-80 shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search concepts, tools, or tags..."
              className="flex h-10 w-full rounded-md border border-input bg-card pl-10 pr-3 py-2 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
        </div>

        {isLoading ? (
          <div className="text-center py-12 text-muted-foreground">Searching knowledge base...</div>
        ) : entries?.length === 0 ? (
          <div className="text-center py-20 border border-dashed rounded-lg bg-card/50">
            <div className="bg-secondary h-12 w-12 rounded-full flex items-center justify-center mx-auto mb-4">
              <BookOpen className="h-6 w-6 text-muted-foreground" />
            </div>
            <h3 className="text-lg font-medium text-foreground">No knowledge entries found</h3>
            <p className="text-sm text-muted-foreground max-w-sm mx-auto mt-2">
              {search ? "Try a different search term." : "The Manager agent distills lessons after successfully completing complex jobs."}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {entries?.map(entry => (
              <Card key={entry.id} className="overflow-hidden transition-all hover:border-primary/30">
                <CardHeader className="bg-muted/30 pb-4 border-b border-border">
                  <div className="flex justify-between items-start gap-4">
                    <CardTitle className="text-lg">{entry.title}</CardTitle>
                    {entry.jobId && (
                      <Link href={`/jobs/${entry.jobId}`} className="shrink-0">
                        <Badge variant="outline" className="font-mono text-[10px] hover:bg-secondary cursor-pointer">
                          Job #{entry.jobId}
                        </Badge>
                      </Link>
                    )}
                  </div>
                  {entry.tags && entry.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-3">
                      {entry.tags.map(tag => (
                        <span key={tag} className="inline-flex items-center gap-1 text-xs text-primary bg-primary/10 px-2 py-0.5 rounded-full font-medium">
                          <Tag className="h-3 w-3" />
                          {tag}
                        </span>
                      ))}
                    </div>
                  )}
                </CardHeader>
                <CardContent className="p-0 divide-y divide-border">
                  <div className="p-5 grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div>
                      <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">What Was Needed</h4>
                      <p className="text-sm text-foreground/90 leading-relaxed">{entry.whatWasNeeded}</p>
                    </div>
                    <div>
                      <h4 className="text-xs font-bold text-muted-foreground uppercase tracking-wider mb-2">What Was Done</h4>
                      <p className="text-sm text-foreground/90 leading-relaxed">{entry.whatWasDone}</p>
                    </div>
                  </div>
                  {entry.lessons && (
                    <div className="p-5 bg-warning/5">
                      <h4 className="text-xs font-bold text-warning-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
                        <Sparkles className="h-3.5 w-3.5 text-warning" /> Key Learnings
                      </h4>
                      <p className="text-sm text-foreground/90 leading-relaxed italic border-l-2 border-warning/50 pl-3 py-1">
                        {entry.lessons}
                      </p>
                    </div>
                  )}
                  <div className="px-5 py-3 text-[10px] text-muted-foreground bg-muted/10">
                    Logged {formatDate(entry.createdAt)}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
// Assuming Sparkles is missing from imports
import { Sparkles } from 'lucide-react';
