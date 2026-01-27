
'use client';

import { DragEvent } from 'react';
import type { Personnel } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { cn } from '@/lib/utils';

interface PersonnelCardProps {
  person: Personnel;
  usedShifts: number;
  skillIcons: { [key: string]: React.ElementType };
  source: { machineId: string | null; dayIndex: number | null; shiftIndex: 1 | 2 | null };
  size?: 'default' | 'small';
}

export default function PersonnelCard({ person, usedShifts, skillIcons, source, size = 'default' }: PersonnelCardProps) {
  const avatar = PlaceHolderImages.find(img => img.id === person.id.replace('personnel-', 'person-'));

  const remainingShifts = person.shifts - usedShifts;
  const hasShiftsLeft = remainingShifts > 0;
  const isFromPool = source.machineId === null;

  // A card is draggable if it's already on the board, OR if it's from the pool AND has shifts left.
  const isDraggable = !isFromPool || hasShiftsLeft;

  const handleDragStart = (e: DragEvent<HTMLDivElement>) => {
    if (!isDraggable) {
        e.preventDefault();
        return;
    }
    e.dataTransfer.setData('personId', person.id);
    e.dataTransfer.setData('source', JSON.stringify(source));
    e.dataTransfer.effectAllowed = 'move';
  };

  const isSmall = size === 'small';
  const initials = person.name.split(' ').map(n => n[0]).join('');

  if (isSmall) {
    return (
      <div
        draggable={isDraggable}
        onDragStart={handleDragStart}
        className={cn(
            "flex cursor-move items-center gap-1.5 rounded bg-card p-1 text-card-foreground shadow-sm transition-shadow hover:shadow-md",
            !isDraggable && "cursor-not-allowed opacity-60"
        )}
      >
        <Avatar className="h-5 w-5 text-xs font-bold">
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <span className="text-xs font-medium truncate flex-1 min-w-0">{person.name}</span>
        <Badge variant={hasShiftsLeft ? 'outline' : 'destructive'} className="text-xs">{remainingShifts}/{person.shifts}</Badge>
      </div>
    );
  }

  return (
    <Card
      draggable={isDraggable}
      onDragStart={handleDragStart}
      className={cn(
        "transition-shadow hover:shadow-lg bg-secondary",
        isDraggable ? "cursor-move" : "cursor-not-allowed opacity-60"
        )}
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-2">
        <div className='flex items-center gap-2'>
            <Avatar className="h-8 w-8">
            <AvatarImage src={avatar?.imageUrl} alt={person.name} data-ai-hint={avatar?.imageHint} />
            <AvatarFallback>{initials}</AvatarFallback>
            </Avatar>
            <CardTitle className="text-sm font-medium">{person.name}</CardTitle>
        </div>
        <Badge variant={hasShiftsLeft ? 'secondary' : 'destructive'} className="text-sm font-bold">
            {remainingShifts} / {person.shifts}
        </Badge>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-1 px-2 pb-2 pt-0">
        {person.skills.map(skill => {
          const Icon = skillIcons[skill] || skillIcons.default;
          return (
            <Badge variant="outline" key={skill} className="text-xs flex items-center gap-1">
                <Icon className="h-3 w-3" />
                {skill}
            </Badge>
          );
        })}
      </CardContent>
    </Card>
  );
}
