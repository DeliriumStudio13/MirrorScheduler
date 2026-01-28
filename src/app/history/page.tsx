'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Personnel } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Card, CardContent } from '@/components/ui/card';

export default function HistoryPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return query(collection(firestore, 'personnel'), orderBy('name'));
  }, [firestore]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  const isLoading = isUserLoading || isLoadingPersonnel;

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
                  <TableHead>Name</TableHead>
                  <TableHead className="text-center">Total First Shifts</TableHead>
                  <TableHead className="text-center">Total Second Shifts</TableHead>
                  <TableHead className="text-center">Total Shifts Worked</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(personnel || []).map((person) => (
                  <TableRow key={person.id}>
                    <TableCell className="font-medium">{person.name}</TableCell>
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
