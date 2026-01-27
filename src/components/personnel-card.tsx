'use client';

import { DragEvent } from 'react';
import type { Personnel } from '@/lib/types';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { PlaceHolderImages } from '@/lib/placeholder-images';

interface PersonnelCardProps {
  person: Personnel;
  skillIcons: { [key: string]: React.ElementType };
  source: { machineId: string | null; dayIndex: number | null };
  size?: 'default' | 'small';
}

export default function PersonnelCard({ person, skillIcons, source, size = 'default' }: PersonnelCardProps) {
  const avatar = PlaceHolderImages.find(img => img.id === person.id.replace('personnel-', 'person-'));

  const handleDragStart = (e: DragEvent<HTMLDivElement>) => {
    e.dataTransfer.setData('personId', person.id);
    e.dataTransfer.setData('source', JSON.stringify(source));
    e.dataTransfer.effectAllowed = 'move';
  };

  const isSmall = size === 'small';
  const initials = person.name.split(' ').map(n => n[0]).join('');

  if (isSmall) {
    return (
      <div
        draggable
        onDragStart={handleDragStart}
        className="flex cursor-move items-center gap-1.5 rounded bg-card p-1 text-card-foreground shadow-sm transition-shadow hover:shadow-md"
      >
        <Avatar className="h-5 w-5 text-xs font-bold">
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <span className="text-xs font-medium truncate flex-1 min-w-0">{person.name}</span>
      </div>
    );
  }

  return (
    <Card
      draggable
      onDragStart={handleDragStart}
      className="cursor-move transition-shadow hover:shadow-lg bg-secondary"
    >
      <CardHeader className="flex flex-row items-center gap-2 space-y-0 p-1">
        <Avatar className="h-6 w-6">
          <AvatarImage src={avatar?.imageUrl} alt={person.name} data-ai-hint={avatar?.imageHint} />
          <AvatarFallback>{initials}</AvatarFallback>
        </Avatar>
        <CardTitle className="text-sm font-medium">{person.name}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-wrap gap-1 px-1 pb-1 pt-0">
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
