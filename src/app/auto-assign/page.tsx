'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useCollection, useMemoFirebase, errorEmitter, FirestorePermissionError } from '@/firebase';
import { collection, doc, setDoc, deleteDoc } from 'firebase/firestore';
import type { Machine, Personnel, Schedule, Requirement, AutoAssignProfile, Restriction, Crew } from '@/lib/types';
import { Loader2, Wand2, PlusCircle, Edit, Trash2, GripVertical, Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import AppHeader from '@/components/header';
import { getWeekNumber } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { runAutoAssigner } from '@/lib/auto-assigner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { useForm, useController } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { addDays, subDays } from 'date-fns';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';

const allRestrictions: { id: Restriction, label: string, description: string }[] = [
    { id: 'no-clopening', label: 'No "Clopening"', description: 'Prevents staff from working a closing shift one day and an opening shift the next.' },
    { id: 'distribute-shifts-evenly', label: 'Distribute Shifts Evenly', description: 'Attempts to balance the number of shifts assigned to each person.' },
    { id: 'balance-shift-types', label: 'Balance 1st/2nd Shifts', description: 'Attempts to assign shifts to balance a person\'s historical ratio of 1st vs. 2nd shifts worked.' },
    { id: 'prefer-crews', label: 'Prefer Crews', description: 'Tries to assign members of a crew to the same machine and shift.' },
    { id: 'maximize-skill-coverage', label: 'Maximize Skill Coverage', description: 'For machines needing multiple skills, prioritizes assignments that cover the most missing skills.' },
];

const profileSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  description: z.string().optional(),
  restrictions: z.array(z.string()).optional(),
});

function ProfileForm({ profile, onClose }: { profile?: AutoAssignProfile, onClose: () => void }) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { register, handleSubmit, control, formState: { errors } } = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    defaultValues: profile || {
      name: '',
      description: '',
      restrictions: ['maximize-skill-coverage', 'no-clopening', 'balance-shift-types', 'distribute-shifts-evenly', 'prefer-crews'],
    },
  });

  const { field: restrictionsField } = useController({ name: 'restrictions', control });
  const [restrictionToAdd, setRestrictionToAdd] = useState('');
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);

  const onSubmit = (data: z.infer<typeof profileSchema>) => {
    let profileData: AutoAssignProfile;
    const finalRestrictions = data.restrictions as Restriction[] || [];

    if (profile) {
      const docRef = doc(firestore, 'auto-assign-profiles', profile.id);
      profileData = { ...profile, ...data, restrictions: finalRestrictions };
      setDoc(docRef, profileData, { merge: true }).catch((serverError) => {
          const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'update', requestResourceData: profileData });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Profile updated.' });
    } else {
      const collectionRef = collection(firestore, 'auto-assign-profiles');
      const newDocRef = doc(collectionRef);
      profileData = { ...data, id: newDocRef.id, restrictions: finalRestrictions };
      setDoc(newDocRef, profileData).catch((serverError) => {
          const permissionError = new FirestorePermissionError({ path: newDocRef.path, operation: 'create', requestResourceData: profileData });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Profile added.' });
    }
    onClose();
  };

  const handleAddRestriction = () => {
    if (restrictionToAdd && !restrictionsField.value?.includes(restrictionToAdd)) {
        restrictionsField.onChange([...(restrictionsField.value || []), restrictionToAdd]);
        setRestrictionToAdd('');
    }
  };

  const handleRemoveRestriction = (id: string) => {
    restrictionsField.onChange(restrictionsField.value?.filter(r => r !== id));
  };
  
  const handleDragStart = (e: React.DragEvent, index: number) => {
    setDraggedIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', index.toString());
  };

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, dropIndex: number) => {
    e.preventDefault();
    if (draggedIndex === null) return;
    
    const draggedItemContent = restrictionsField.value?.[draggedIndex];
    if (!draggedItemContent) return;

    const newRestrictions = restrictionsField.value?.filter((_, i) => i !== draggedIndex) || [];
    newRestrictions.splice(dropIndex, 0, draggedItemContent);
    restrictionsField.onChange(newRestrictions);
    setDraggedIndex(null);
  };
  
  const unselectedRestrictions = allRestrictions.filter(r => !restrictionsField.value?.includes(r.id));
  const restrictionDetailsMap = new Map(allRestrictions.map(r => [r.id, r]));


  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="name">Profile Name</Label>
        <Input id="name" {...register('name')} />
        {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
      </div>
      <div>
        <Label htmlFor="description">Description</Label>
        <Textarea id="description" {...register('description')} />
      </div>
      <div>
        <Label>Prioritized Restrictions</Label>
        <div className="mt-2 space-y-2 rounded-md border p-2">
            {(restrictionsField.value || []).map((id, index) => {
                const restriction = restrictionDetailsMap.get(id as Restriction);
                if (!restriction) return null;
                return (
                    <div
                        key={id}
                        draggable
                        onDragStart={(e) => handleDragStart(e, index)}
                        onDragOver={(e) => handleDragOver(e, index)}
                        onDrop={(e) => handleDrop(e, index)}
                        className={cn("flex items-center space-x-2 rounded-md border p-3 bg-background",
                           draggedIndex === index ? "opacity-50" : ""
                        )}
                    >
                        <GripVertical className="h-5 w-5 text-muted-foreground cursor-grab" />
                        <div className="flex-1 grid gap-1.5 leading-none">
                            <label className="font-medium">
                                {index + 1}. {restriction.label}
                            </label>
                            <p className="text-muted-foreground text-sm">
                                {restriction.description}
                            </p>
                        </div>
                        <Button type="button" variant="ghost" size="icon" onClick={() => handleRemoveRestriction(id)} className="text-destructive hover:text-destructive">
                           <Trash2 className="h-4 w-4"/>
                        </Button>
                    </div>
                )
            })}
             {(restrictionsField.value?.length || 0) === 0 && (
                <p className="text-center text-sm text-muted-foreground py-4">No restrictions added.</p>
             )}
        </div>
        <div className="flex items-center space-x-2 mt-2">
            <Select value={restrictionToAdd} onValueChange={setRestrictionToAdd}>
                <SelectTrigger>
                    <SelectValue placeholder="Select a restriction to add..." />
                </SelectTrigger>
                <SelectContent>
                    {unselectedRestrictions.map(r => (
                        <SelectItem key={r.id} value={r.id}>{r.label}</SelectItem>
                    ))}
                </SelectContent>
            </Select>
            <Button type="button" onClick={handleAddRestriction} disabled={!restrictionToAdd}>
                Add
            </Button>
        </div>
      </div>
      <DialogFooter className='pt-4'>
        <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
        <Button type="submit">Save Profile</Button>
      </DialogFooter>
    </form>
  );
}


export default function AutoAssignPage() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isAssigning, setIsAssigning] = useState<string | null>(null);
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<AutoAssignProfile | undefined>(undefined);
  const [selectedDate, setSelectedDate] = useState(new Date());

  // Data Fetching
  const machinesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'machines');
  }, [firestore, user]);
  const { data: machines, isLoading: isLoadingMachines } = useCollection<Machine>(machinesQuery);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'personnel');
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  const requirementsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'requirements');
  }, [firestore, user]);
  const { data: requirements, isLoading: isLoadingRequirements } = useCollection<Requirement>(requirementsQuery);
  
  const profilesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'auto-assign-profiles');
  }, [firestore, user]);
  const { data: profiles, isLoading: isLoadingProfiles } = useCollection<AutoAssignProfile>(profilesQuery);
  
  const crewsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'crews');
  }, [firestore, user]);
  const { data: crews, isLoading: isLoadingCrews } = useCollection<Crew>(crewsQuery);

  useEffect(() => {
    if (!isUserLoading && !user) router.push('/login');
  }, [user, isUserLoading, router]);

  const scheduleId = useMemo(() => `week-${selectedDate.getFullYear()}-${getWeekNumber(selectedDate)}`, [selectedDate]);

  const handleRunAutoAssign = (profile: AutoAssignProfile) => {
    if (!personnel || !machines || !requirements || !firestore || !crews) {
      toast({ variant: 'destructive', title: 'Error', description: 'Required data is not loaded yet.' });
      return;
    }
    setIsAssigning(profile.id);

    try {
        const newAssignmentsMap = runAutoAssigner(personnel, machines, requirements, profile, crews);

        const scheduleRef = doc(firestore, 'schedules', scheduleId);
        const scheduleData = { id: scheduleId, assignments: newAssignmentsMap };
        
        setDoc(scheduleRef, scheduleData, { merge: true })
            .then(() => {
                toast({
                    title: 'Auto-Assignment Complete',
                    description: `The schedule for Week ${getWeekNumber(selectedDate)} has been generated using the "${profile.name}" profile.`,
                });
                router.push('/');
            })
            .catch((serverError) => {
                const permissionError = new FirestorePermissionError({ path: scheduleRef.path, operation: 'update', requestResourceData: scheduleData });
                errorEmitter.emit('permission-error', permissionError);
            })
            .finally(() => {
                 setIsAssigning(null);
            });
    } catch (error) {
        console.error("Auto-assignment failed: ", error);
        toast({ variant: 'destructive', title: 'Auto-Assignment Failed', description: 'An unexpected error occurred.' });
        setIsAssigning(null);
    }
  };

  const handleEdit = (profile: AutoAssignProfile) => {
    setEditingProfile(profile);
    setIsDialogOpen(true);
  };
  
  const handleDelete = (profileId: string) => {
    const docRef = doc(firestore, 'auto-assign-profiles', profileId);
    deleteDoc(docRef).catch((serverError) => {
        const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'delete' });
        errorEmitter.emit('permission-error', permissionError);
    });
    toast({ title: 'Success', description: 'Profile deleted.' });
  };

  const handleDialogClose = () => {
    setIsDialogOpen(false);
    setEditingProfile(undefined);
  };

  const handleWeekSelect = (week: number) => {
    const year = selectedDate.getFullYear();
    const simple = new Date(year, 0, 1 + (week - 1) * 7);
    const dow = simple.getDay();
    const weekStart = simple;
    // Get the Monday of the week
    if (dow <= 4) {
        weekStart.setDate(simple.getDate() - simple.getDay() + 1);
    } else {
        weekStart.setDate(simple.getDate() + 8 - simple.getDay());
    }
    setSelectedDate(new Date(weekStart));
  };
  
  const yearWeeks = Array.from({ length: 53 }, (_, i) => i + 1);

  const isLoading = isUserLoading || isLoadingMachines || isLoadingPersonnel || isLoadingRequirements || isLoadingProfiles || isLoadingCrews;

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
        <div className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold font-headline">Auto-Assign Profiles</h1>
              <p className="text-muted-foreground">Manage and run profiles to automatically generate the weekly schedule.</p>
               <div className="flex items-center gap-2 mt-4">
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(subDays(selectedDate, 7))}>
                      <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="w-[200px] justify-start text-left font-normal">
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          <span>{`Week ${getWeekNumber(selectedDate)}`}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-[200px]">
                      <ScrollArea className="h-72">
                        {yearWeeks.map(week => (
                          <DropdownMenuItem key={week} onClick={() => handleWeekSelect(week)}>
                            Week {week}
                          </DropdownMenuItem>
                        ))}
                      </ScrollArea>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                      <ChevronRight className="h-4 w-4" />
                  </Button>
              </div>
            </div>
             <Dialog open={isDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) handleDialogClose(); setIsDialogOpen(isOpen); }}>
                <DialogTrigger asChild>
                    <Button onClick={() => { setEditingProfile(undefined); setIsDialogOpen(true); }}>
                        <PlusCircle className="mr-2 h-4 w-4" />
                        Create Profile
                    </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-xl">
                    <DialogHeader>
                        <DialogTitle>{editingProfile ? 'Edit Profile' : 'Add New Profile'}</DialogTitle>
                    </DialogHeader>
                    <ProfileForm profile={editingProfile} onClose={handleDialogClose} />
                </DialogContent>
            </Dialog>
        </div>

        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
            {(profiles || []).map(profile => (
                 <Card key={profile.id} className="flex flex-col">
                    <CardHeader>
                        <div className="flex justify-between items-start">
                            <div>
                                <CardTitle>{profile.name}</CardTitle>
                                <CardDescription>{profile.description}</CardDescription>
                            </div>
                            <div className="flex items-center">
                                <Button variant="ghost" size="icon" onClick={() => handleEdit(profile)}>
                                    <Edit className="h-4 w-4" />
                                </Button>
                                <AlertDialog>
                                    <AlertDialogTrigger asChild>
                                        <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive">
                                            <Trash2 className="h-4 w-4" />
                                        </Button>
                                    </AlertDialogTrigger>
                                    <AlertDialogContent>
                                        <AlertDialogHeader>
                                            <AlertDialogTitle>Are you sure?</AlertDialogTitle>
                                            <AlertDialogDescription>
                                                This will permanently delete the "{profile.name}" profile.
                                            </AlertDialogDescription>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter>
                                            <AlertDialogCancel>Cancel</AlertDialogCancel>
                                            <AlertDialogAction onClick={() => handleDelete(profile.id)}>Delete</AlertDialogAction>
                                        </AlertDialogFooter>
                                    </AlertDialogContent>
                                </AlertDialog>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="flex-grow">
                        <h4 className="text-sm font-medium mb-2">Active Profile Restrictions (In Order of Priority):</h4>
                        <ul className="list-decimal list-inside text-sm text-muted-foreground space-y-1">
                            {(profile.restrictions && profile.restrictions.length > 0) ?
                                profile.restrictions.map(r => <li key={r}>{(allRestrictions.find(i => i.id === r) || {label: r}).label}</li>) :
                                <li className="list-none italic">None selected</li>
                            }
                        </ul>
                        <h4 className="text-sm font-medium mt-4 mb-2">Hard Constraints (Always On):</h4>
                        <ul className="list-disc list-inside text-sm text-muted-foreground space-y-1">
                            <li>Personnel must be active</li>
                            <li>One assignment per person per day</li>
                            <li>Weekly shift capacity respected</li>
                            <li>Minimum one required skill per person</li>
                            <li>Machine staffing is not exceeded</li>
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
                            {isAssigning === profile.id ? 'Assigning...' : `Run "${profile.name}"`}
                        </Button>
                    </CardFooter>
                </Card>
            ))}
        </div>
      </main>
    </div>
  );
}
