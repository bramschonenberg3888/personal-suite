'use client';

import { useId, useState } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface FilterCardProps {
  active: boolean;
  children: React.ReactNode;
}

// On phones the filters fold away so the numbers come first; from sm up they are always shown
export function FilterCard({ active, children }: FilterCardProps) {
  const [open, setOpen] = useState(false);
  const contentId = useId();

  return (
    <Card>
      <CardContent>
        <Button
          variant="ghost"
          className="h-11 w-full justify-between px-2 sm:hidden"
          aria-expanded={open}
          aria-controls={contentId}
          onClick={() => setOpen((v) => !v)}
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal aria-hidden="true" />
            Filters
            {active && <Badge variant="secondary">Active</Badge>}
          </span>
          <ChevronDown
            aria-hidden="true"
            className={cn('transition-transform', open && 'rotate-180')}
          />
        </Button>
        <div
          id={contentId}
          className={cn(
            'mt-3 flex-wrap items-end justify-between gap-4 sm:mt-0 sm:flex',
            open ? 'flex' : 'hidden'
          )}
        >
          {children}
        </div>
      </CardContent>
    </Card>
  );
}
