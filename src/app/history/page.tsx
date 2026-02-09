
'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Personnel, Schedule } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useMemo } from 'react';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Main component
export default function HistoryPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  // State for the selected year, defaulting to the current year
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear().toString());

  // Redirect if not logged in
  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  // Fetch all personnel, ordered by name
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

  // Memoized calculation for yearly shift totals.
  // This is the new, robust logic that calculates totals from the source of truth.
  const yearlyShiftTotals = useMemo(() => {
    const totals = new Map<string, { first: number, second: number }>();
    if (!personnel || !schedules) return totals;

    // Initialize totals for all personnel to ensure everyone is listed
    personnel.forEach(p => {
      totals.set(p.id, { first: 0, second: 0 });
    });

    // Filter for published schedules in the selected year
    const relevantSchedules = schedules.filter(
      s => s.isPublished && s.id.startsWith(`week-${selectedYear}`)
    );

    // Aggregate counts from the relevant schedules
    for (const schedule of relevantSchedules) {
      for (const assignmentList of Object.values(schedule.assignments)) {
        for (const assignment of assignmentList) {
          const personTotal = totals.get(assignment.personnelId);
          if (personTotal) {
            if (assignment.shiftIndex === 1) {
              personTotal.first++;
            } else if (assignment.shiftIndex === 2) {
              personTotal.second++;
            }
          }
        }
      }
    }

    return totals;
  }, [personnel, schedules, selectedYear]);

  // Create a list of available years for the dropdown selector
  const availableYears = useMemo(() => {
    if (!schedules) return [new Date().getFullYear().toString()];
    const years = new Set(schedules.map(s => s.id.split('-')[1]));
    if (!years.has(new Date().getFullYear().toString())) {
      years.add(new Date().getFullYear().toString());
    }
    return Array.from(years).sort((a, b) => parseInt(b) - parseInt(a));
  }, [schedules]);

  const isLoading = isUserLoading || isLoadingPersonnel || isLoadingSchedules;

  // Loading state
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

  // Main UI
  return (
    <div className="flex h-screen w-full flex-col">
      <AppHeader />
      <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
        <div className="mb-6 flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold font-headline">Personnel Shift History</h1>
            <p className="text-muted-foreground">Review the historical shift counts for each staff member by year.</p>
          </div>
          <div className="w-[120px]">
            <Select value={selectedYear} onValueChange={setSelectedYear}>
              <SelectTrigger>
                <SelectValue placeholder="Select year" />
              </SelectTrigger>
              <SelectContent>
                {availableYears.map(year => (
                  <SelectItem key={year} value={year}>{year}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[300px]">Name</TableHead>
                  <TableHead className="text-center">Total 1st Shifts</TableHead>
                  <TableHead className="text-center">Total 2nd Shifts</TableHead>
                  <TableHead className="text-center font-bold">Grand Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(personnel || []).map((person) => {
                  const totals = yearlyShiftTotals.get(person.id) || { first: 0, second: 0 };
                  const grandTotal = totals.first + totals.second;

                  return (
                    <TableRow key={person.id}>
                      <TableCell className="font-medium">{person.name}</TableCell>
                      <TableCell className="text-center">{totals.first}</TableCell>
                      <TableCell className="text-center">{totals.second}</TableCell>
                      <TableCell className="text-center font-bold">{grandTotal}</TableCell>
                    </TableRow>
                  );
                })}
                 {(personnel?.length || 0) === 0 && (
                    <TableRow>
                        <TableCell colSpan={4} className="text-center text-muted-foreground h-24">
                            No personnel found.
                        </TableCell>
                    </TableRow>
                 )}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
