'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Personnel, Schedule } from '@/lib/types';
import { Loader2, ChevronLeft, ChevronRight } from 'lucide-react';
import AppHeader from '@/components/header';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { getWeekNumber } from '@/lib/utils';
import { addDays, subDays } from 'date-fns';

export default function HistoryPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  // State to manage the end date of the 3-week view
  const [endDate, setEndDate] = useState(new Date());

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  // Fetch personnel data
  const personnelQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'personnel'), orderBy('name'));
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  // Fetch all schedules
  const schedulesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'schedules');
  }, [firestore, user]);
  const { data: schedules, isLoading: isLoadingSchedules } = useCollection<Schedule>(schedulesQuery);
  
  // Memoize schedules map for quick lookup
  const schedulesMap = useMemo(() => {
    if (!schedules) return new Map<string, Schedule>();
    return new Map(schedules.map(s => [s.id, s]));
  }, [schedules]);

  // Generate the headers for the 3 weeks to display
  const weekHeaders = useMemo(() => {
    const headers = [];
    for (let i = 2; i >= 0; i--) {
      const date = subDays(endDate, i * 7);
      const year = date.getFullYear();
      const week = getWeekNumber(date);
      headers.push({
        label: `Week ${week}`,
        scheduleId: `week-${year}-${week}`
      });
    }
    return headers;
  }, [endDate]);

  const getShiftTypesForWeek = (personId: string, scheduleId: string): string => {
    const schedule = schedulesMap.get(scheduleId);
    if (!schedule || !schedule.assignments) return '—';

    const shiftTypes = new Set<number>();
    Object.values(schedule.assignments).flat().forEach(assignment => {
      if (assignment.personnelId === personId) {
        shiftTypes.add(assignment.shiftIndex);
      }
    });

    if (shiftTypes.size === 0) return '—';
    const types = Array.from(shiftTypes).sort();
    if (types.length === 2) return '1st & 2nd';
    if (types[0] === 1) return '1st';
    if (types[0] === 2) return '2nd';
    return '—';
  };

  const handlePrevWeeks = () => {
    setEndDate(subDays(endDate, 21));
  };

  const handleNextWeeks = () => {
    setEndDate(addDays(endDate, 21));
  };


  const isLoading = isUserLoading || isLoadingPersonnel || isLoadingSchedules;

  if (isLoading || !user) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col">
      <AppHeader />
      <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
        <div className="mb-6">
          <h1 className="text-3xl font-bold font-headline">Personnel Shift History</h1>
          <p className="text-muted-foreground">Review the historical shift counts for each staff member.</p>
        </div>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[250px]">Name</TableHead>
                  {weekHeaders.map((header, index) => (
                    <TableHead key={header.scheduleId} className="text-center">
                       <div className="flex items-center justify-center gap-2">
                         {index === 0 && <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handlePrevWeeks}><ChevronLeft className="h-4 w-4" /></Button>}
                         <span>{header.label}</span>
                         {index === weekHeaders.length - 1 && <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleNextWeeks}><ChevronRight className="h-4 w-4" /></Button>}
                       </div>
                    </TableHead>
                  ))}
                  <TableHead className="text-center">Total First Shifts</TableHead>
                  <TableHead className="text-center">Total Second Shifts</TableHead>
                  <TableHead className="text-center">Total Shifts Worked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(personnel || []).map((person) => (
                  <TableRow key={person.id}>
                    <TableCell className="font-medium">{person.name}</TableCell>
                    {weekHeaders.map(header => (
                        <TableCell key={`${person.id}-${header.scheduleId}`} className="text-center">
                            {getShiftTypesForWeek(person.id, header.scheduleId)}
                        </TableCell>
                    ))}
                    <TableCell className="text-center">{person.shiftCounts?.first || 0}</TableCell>
                    <TableCell className="text-center">{person.shiftCounts?.second || 0}</TableCell>
                    <TableCell className="text-center">{(person.shiftCounts?.first || 0) + (person.shiftCounts?.second || 0)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
