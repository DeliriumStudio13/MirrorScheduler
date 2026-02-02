
"use client";

import { DragEvent } from 'react';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import PersonnelCard from './personnel-card';
import { Users } from 'lucide-react';
import type { Personnel } from '@/lib/types';
import { cn } from '@/lib/utils';

interface PersonnelPoolProps {
  personnelData: (Personnel & { usedShifts: number })[];
  skillIcons: { [key: string]: React.ElementType };
  onDrop: (e: DragEvent<HTMLDivElement>, machineId: string | null, dayIndex: number | null, shiftIndex: 1 | 2 | null) => void;
  className?: string;
}

export default function PersonnelPool({ personnelData, skillIcons, onDrop, className }: PersonnelPoolProps) {

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };

  return (
    <aside
      className={cn("flex h-full w-full max-w-xs flex-col border-r bg-card", className)}
      onDrop={(e) => onDrop(e, null, null, null)}
      onDragOver={handleDragOver}
    >
      <div className="p-4">
        <div className="flex items-center gap-2">
            <Users className="h-6 w-6 text-primary" />
            <h2 className="text-xl font-bold font-headline">Available Personnel</h2>
        </div>
        <p className="text-sm text-muted-foreground">{personnelData.length} staff members</p>
      </div>
      <Separator />
      <ScrollArea className="flex-1">
        <div className="p-4 space-y-2">
          {personnelData.length > 0 ? (
            personnelData.map(p => (
              <PersonnelCard
                key={p.id}
                person={p}
                usedShifts={p.usedShifts}
                skillIcons={skillIcons}
                source={{ machineId: null, dayIndex: null, shiftIndex: null }}
              />
            ))
          ) : (
            <div className="text-center text-muted-foreground p-8">
              <p>No active personnel.</p>
            </div>
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}
