import type { Machine, Personnel, Schedule, Day } from '@/lib/types';
import { DragEvent } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import PersonnelCard from './personnel-card';

interface WeeklyGridProps {
  machines: Machine[];
  days: Day[];
  schedule: Schedule;
  personnelMap: Record<string, Personnel>;
  skillIcons: { [key: string]: React.ElementType };
  onDrop: (e: DragEvent<HTMLDivElement>, machineId: string | null, dayIndex: number | null) => void;
}

const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
};

export default function WeeklyGrid({ machines, days, schedule, personnelMap, skillIcons, onDrop }: WeeklyGridProps) {
  return (
    <div className="rounded-lg border overflow-hidden">
      <Table className="w-full table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[200px]">Machine</TableHead>
            {days.map(day => (
              <TableHead key={day} className="text-center">{day}</TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {machines.map(machine => (
            <TableRow key={machine.id}>
              <TableCell className="font-medium align-top p-2">
                <div className="font-bold truncate">{machine.name}</div>
                <div className="text-sm text-muted-foreground">
                  Req: {machine.headcount}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {machine.requiredSkills.map(skill => {
                    const Icon = skillIcons[skill] || skillIcons.default;
                    return (
                      <Badge variant="secondary" key={skill} className="flex items-center gap-1">
                        <Icon className="h-3 w-3" />
                        {skill}
                      </Badge>
                    );
                  })}
                </div>
              </TableCell>
              {days.map((day, dayIndex) => {
                const assignmentKey = `${machine.id}-${dayIndex}`;
                const assignedIds = schedule.assignments[assignmentKey] || [];
                return (
                  <TableCell
                    key={`${machine.id}-${day}`}
                    className="align-top p-2"
                    onDrop={(e) => onDrop(e, machine.id, dayIndex)}
                    onDragOver={handleDragOver}
                  >
                    <div className="space-y-1 min-h-[60px]">
                      {assignedIds.map(personId => {
                        const person = personnelMap[personId];
                        return person ? (
                          <PersonnelCard
                            key={personId}
                            person={person}
                            skillIcons={skillIcons}
                            source={{ machineId: machine.id, dayIndex }}
                            size="small"
                          />
                        ) : null;
                      })}
                    </div>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
