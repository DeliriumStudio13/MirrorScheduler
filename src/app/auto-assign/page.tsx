'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, doc, setDoc } from 'firebase/firestore';
import type { Machine, Personnel, Schedule, Requirement, AutoAssignProfile } from '@/lib/types';
import { Loader2, Wand2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { getWeekNumber } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { runAutoAssigner } from '@/lib/auto-assigner';

export default function AutoAssignPage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isAssigning, setIsAssigning] = useState<string | null>(null);

  // Data Fetching
  const machinesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, 'machines');
  }, [firestore]);
  const { data: machines, isLoading: isLoadingMachines } = useCollection<Machine>(machinesQuery);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, 'personnel');
  }, [firestore]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  const requirementsQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, 'requirements');
  }, [firestore]);
  const { data: requirements, isLoading: isLoadingRequirements } = useCollection<Requirement>(requirementsQuery);
  
  const profilesQuery = useMemoFirebase(() => {
    if (!firestore) return null;
    return collection(firestore, 'auto-assign-profiles');
  }, [firestore]);
  const { data: profiles, isLoading: isLoadingProfiles } = useCollection<AutoAssignProfile>(profilesQuery);


  // Redirect if not logged in
  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const scheduleId = useMemo(() => `week-${new Date().getFullYear()}-${getWeekNumber(new Date())}`, []);

  const handleRunAutoAssign = async (profile: AutoAssignProfile) => {
    if (!personnel || !machines || !requirements || !firestore) {
      toast({ variant: 'destructive', title: 'Error', description: 'Required data is not loaded yet.' });
      return;
    }
    setIsAssigning(profile.id);

    try {
        // This is a placeholder for the actual algorithmic implementation.
        // The algorithm will be built in a separate step and will not use AI.
        const newAssignments = runAutoAssigner(personnel, machines, requirements, profile);
        
        const scheduleRef = doc(firestore, 'schedules', scheduleId);
        await setDoc(scheduleRef, { id: scheduleId, assignments: newAssignments }, { merge: true });

        toast({
            title: 'Auto-Assignment Complete',
            description: `The schedule has been generated using the "${profile.name}" profile.`,
        });
        router.push('/');

    } catch (error) {
        console.error("Auto-assignment failed: ", error);
        toast({
            variant: 'destructive',
            title: 'Auto-Assignment Failed',
            description: 'An unexpected error occurred during the assignment process.',
        });
    } finally {
        setIsAssigning(null);
    }
  };


  const isLoading = isUserLoading || isLoadingMachines || isLoadingPersonnel || isLoadingRequirements || isLoadingProfiles;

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
            <h1 className="text-3xl font-bold font-headline">Auto-Assign Scheduler</h1>
            <p className="text-muted-foreground">Select a profile to automatically generate the weekly schedule.</p>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {(profiles || []).map(profile => (
                 <Card key={profile.id}>
                    <CardHeader>
                        <CardTitle>{profile.name}</CardTitle>
                        <CardDescription>{profile.description}</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <h4 className="text-sm font-medium mb-2">Restrictions:</h4>
                        <ul className="list-disc list-inside text-sm text-muted-foreground">
                            {(profile.restrictions || []).map(r => <li key={r}>{r}</li>)}
                            <li>Personnel skills must match machine skills</li>
                            <li>Shift capacity must be respected</li>
                            <li>Personnel can only work one shift per day</li>
                            <li>Weekly shift limits are respected</li>
                        </ul>
                    </CardContent>
                    <CardFooter>
                        <Button
                            onClick={() => handleRunAutoAssign(profile)}
                            disabled={isAssigning !== null}
                            className="w-full"
                        >
                            {isAssigning === profile.id ? (
                                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            ) : (
                                <Wand2 className="mr-2 h-4 w-4" />
                            )}
                            {isAssigning === profile.id ? 'Assigning...' : 'Run Profile'}
                        </Button>
                    </CardFooter>
                </Card>
            ))}
        </div>
      </main>
    </div>
  );
}
