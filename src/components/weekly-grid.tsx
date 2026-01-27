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
  personnel: Personnel[];
  onDrop: (e: DragEvent<HTMLDivElement>, machineId: string | null, dayIndex: number | null) => void;
}

const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
};

export default function WeeklyGrid({ machines, days, schedule, personnelMap, skillIcons, personnel, onDrop }: WeeklyGridProps) {
    const totalRequiredHeadcount = machines.reduce((sum, machine) => sum + machine.headcount, 0);

    const getAssignedCountForDay = (dayIndex: number) => {
        let assignedCount = 0;
        if (schedule && schedule.assignments) {
            for (const key in schedule.assignments) {
                // Ensure we are iterating over own properties of the object
                if (Object.prototype.hasOwnProperty.call(schedule.assignments, key)) {
                    const parts = key.split('-');
                    const day = parseInt(parts[parts.length - 1], 10);
                    if (day === dayIndex) {
                        const personnelList = schedule.assignments[key];
                        if (Array.isArray(personnelList)) {
                            assignedCount += personnelList.length;
                        }
                    }
                }
            }
        }
        return assignedCount;
    };

  return (
    <div className="rounded-lg border overflow-hidden">
      <Table className="w-full table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[200px]">Machine</TableHead>
            {days.map((day, dayIndex) => {
                const assignedCount = getAssignedCountForDay(dayIndex);
                return (
                    <TableHead key={day} className="text-center">
                        <div>{day}</div>
                        <div className="text-xs font-normal text-muted-foreground">
                            {assignedCount} / {totalRequiredHeadcount}
                        </div>
                    </TableHead>
                );
            })}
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
