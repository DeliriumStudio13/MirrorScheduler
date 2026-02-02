
'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2, Loader2 } from 'lucide-react';
import type { Machine, Requirement, Schedule, Skill } from '@/lib/types';
import AppHeader from '@/components/header';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableHeader,
  TableRow,
  TableHead,
  TableBody,
  TableCell,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter,
  DialogClose,
} from '@/components/ui/dialog';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFirestore, errorEmitter, FirestorePermissionError, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { doc, setDoc, deleteDoc, collection, writeBatch, query, where, getDocs } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { getWeekNumber } from '@/lib/utils';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';

const machineSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  description: z.string().optional(),
  requiredSkills: z.array(z.string()).optional(),
  hasTwoShifts: z.boolean().optional(),
  order: z.coerce.number(),
});

function MachineForm({
  machine,
  skills,
  onClose,
  machineCount,
}: {
  machine?: Machine;
  skills: Skill[];
  onClose: () => void;
  machineCount: number;
}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.infer<typeof machineSchema>>({
    resolver: zodResolver(machineSchema),
    defaultValues: machine ? { ...machine } : {
      name: '',
      description: '',
      requiredSkills: [],
      hasTwoShifts: false,
      order: machineCount,
    },
  });

  const onSubmit = (data: z.infer<typeof machineSchema>) => {
    if (machine) {
      // Update existing machine
      const docRef = doc(firestore, 'machines', machine.id);
      const machineData = { ...machine, ...data, requiredSkills: data.requiredSkills || [] };
      setDoc(docRef, machineData, { merge: true }).catch((serverError) => {
          const permissionError = new FirestorePermissionError({
              path: docRef.path,
              operation: 'update',
              requestResourceData: machineData,
          });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Machine updated.' });
    } else {
      // Create new machine and its default requirements
      const batch = writeBatch(firestore);
      
      const machinesCollectionRef = collection(firestore, 'machines');
      const newMachineDocRef = doc(machinesCollectionRef);
      
      const machineData: Machine = {
        ...data,
        id: newMachineDocRef.id,
        requiredSkills: data.requiredSkills || [],
        hasTwoShifts: data.hasTwoShifts || false,
      };
      batch.set(newMachineDocRef, machineData);

      // Create default requirements for Mon-Fri with a default of 1 person for shift 1.
      const requirementsCollectionRef = collection(firestore, 'requirements');
      for (let i = 0; i < 5; i++) {
        const newReqDocRef = doc(requirementsCollectionRef, `req-${newMachineDocRef.id}-${i}`);
        const reqData: Requirement = {
          id: newReqDocRef.id,
          machineId: newMachineDocRef.id,
          dayIndex: i,
          requiredHeadcounts: {
            shift1: 1, // Sensible default
            shift2: 0,
          },
        };
        batch.set(newReqDocRef, reqData);
      }

      batch.commit()
        .then(() => {
          toast({ title: 'Success', description: 'Machine and default requirements added.' });
        })
        .catch((serverError) => {
          // A generic error for the batch write is acceptable here.
          const permissionError = new FirestorePermissionError({
            path: 'batch-write-new-machine',
            operation: 'write',
          });
          errorEmitter.emit('permission-error', permissionError);
          toast({ variant: 'destructive', title: 'Error', description: 'Could not create the new machine and its requirements.' });
        });
    }
    onClose();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="name">Machine Name</Label>
        <Input id="name" {...register('name')} />
        {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
      </div>
      <div>
        <Label htmlFor="description">Description</Label>
        <Input id="description" {...register('description')} />
      </div>
      <div>
        <Label>Required Skills</Label>
        <div className="grid grid-cols-2 gap-2 mt-2">
            {skills.map((skill) => (
                <Controller
                    key={skill.id}
                    name="requiredSkills"
                    control={control}
                    render={({ field }) => (
                        <div className="flex items-center space-x-2">
                            <Checkbox
                                id={`skill-${skill.id}`}
                                checked={field.value?.includes(skill.name)}
                                onCheckedChange={(checked) => {
                                    const updatedSkills = checked
                                        ? [...(field.value || []), skill.name]
                                        : (field.value || []).filter((value) => value !== skill.name);
                                    field.onChange(updatedSkills);
                                }}
                            />
                            <label htmlFor={`skill-${skill.id}`} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                                {skill.name}
                            </label>
                        </div>
                    )}
                />
            ))}
        </div>
      </div>
      <div className="flex items-center space-x-2 pt-2">
        <Controller
          name="hasTwoShifts"
          control={control}
          render={({ field }) => (
            <Switch id="hasTwoShifts" checked={field.value} onCheckedChange={field.onChange} />
          )}
        />
        <Label htmlFor="hasTwoShifts">Two Shifts</Label>
      </div>
      <div>
        <Label htmlFor="order">Display Order</Label>
        <Input id="order" type="number" {...register('order')} />
        {errors.order && <p className="text-destructive text-sm">{errors.order.message}</p>}
      </div>
      <DialogFooter className='pt-4'>
        <DialogClose asChild>
            <Button type="button" variant="secondary">Cancel</Button>
        </DialogClose>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}

export function MachinesClientPage({ initialMachines }: { initialMachines: Machine[] }) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingMachine, setEditingMachine] = useState<Machine | undefined>(undefined);
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    const skillsQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return collection(firestore, 'skills');
    }, [firestore, user]);
    const { data: skills, isLoading: isLoadingSkills } = useCollection<Skill>(skillsQuery);

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingMachine(undefined);
    };

    const handleEdit = (machine: Machine) => {
        setEditingMachine(machine);
        setIsDialogOpen(true);
    };

    const handleFieldChange = (machine: Machine, field: 'hasTwoShifts' | 'order', value: boolean | number) => {
        const docRef = doc(firestore, 'machines', machine.id);
        const updatedData = { [field]: value };
        setDoc(docRef, updatedData, { merge: true }).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: docRef.path,
                operation: 'update',
                requestResourceData: updatedData,
            });
            errorEmitter.emit('permission-error', permissionError);
        });
    }

    const handleDelete = async (machineId: string) => {
        const batch = writeBatch(firestore);

        // 1. Delete the machine document
        const machineRef = doc(firestore, 'machines', machineId);
        batch.delete(machineRef);

        // 2. Find and delete all related requirements
        const reqQuery = query(collection(firestore, 'requirements'), where('machineId', '==', machineId));
        const reqSnapshot = await getDocs(reqQuery);
        reqSnapshot.forEach(doc => batch.delete(doc.ref));

        // 3. Unschedule personnel from this machine in all schedules
        const schedulesSnap = await getDocs(query(collection(firestore, 'schedules')));
        schedulesSnap.forEach(scheduleDoc => {
            const schedule = scheduleDoc.data() as Schedule;
            const newAssignments = { ...schedule.assignments };
            let scheduleWasModified = false;
            Object.keys(newAssignments).forEach(key => {
                if (key.startsWith(machineId)) {
                    delete newAssignments[key];
                    scheduleWasModified = true;
                }
            });
            if (scheduleWasModified) {
                batch.update(scheduleDoc.ref, { assignments: newAssignments });
            }
        });
        
        batch.commit().then(() => {
            toast({ title: 'Success', description: 'Machine, its requirements, and all assignments have been deleted.' });
        }).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: machineRef.path,
                operation: 'delete',
            });
            errorEmitter.emit('permission-error', permissionError);
        });
    };

    if (isLoadingSkills || !skills) {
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
                        <h1 className="text-3xl font-bold font-headline">Manage Machines</h1>
                        <p className="text-muted-foreground">Add, edit, or remove machines. Daily headcount is managed on the main schedule page.</p>
                    </div>
                    <Dialog open={isDialogOpen} onOpenChange={(isOpen) => {
                        if (!isOpen) handleDialogClose();
                        setIsDialogOpen(isOpen);
                    }}>
                        <DialogTrigger asChild>
                            <Button onClick={() => {
                                setEditingMachine(undefined);
                                setIsDialogOpen(true);
                            }}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Machine
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{editingMachine ? 'Edit Machine' : 'Add New Machine'}</DialogTitle>
                            </DialogHeader>
                            <MachineForm machine={editingMachine} skills={skills} onClose={handleDialogClose} machineCount={initialMachines.length} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Name</TableHead>
                                <TableHead>Description</TableHead>
                                <TableHead>Required Skills</TableHead>
                                <TableHead>Two Shifts</TableHead>
                                <TableHead className="w-[100px]">Order</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialMachines.map((machine) => (
                                <TableRow key={machine.id}>
                                    <TableCell className="font-medium">{machine.name}</TableCell>
                                    <TableCell className="text-muted-foreground">{machine.description}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap gap-1">
                                            {(machine.requiredSkills || []).map((skill) => (
                                                <Badge key={skill} variant="secondary">{skill}</Badge>
                                            ))}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <Switch
                                            checked={machine.hasTwoShifts || false}
                                            onCheckedChange={(checked) => handleFieldChange(machine, 'hasTwoShifts', checked)}
                                        />
                                    </TableCell>
                                    <TableCell>
                                        <Input
                                            type="number"
                                            defaultValue={machine.order}
                                            onBlur={(e) => {
                                                const val = parseInt(e.target.value, 10);
                                                if (machine.order !== val && !isNaN(val)) {
                                                    handleFieldChange(machine, 'order', val);
                                                }
                                            }}
                                            className="h-8 w-16"
                                        />
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(machine)}>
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
                                                    <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                                                    <AlertDialogDescription>
                                                        This action cannot be undone. This will permanently delete this machine, all its daily requirements, and remove all its assignments from the schedule.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={() => handleDelete(machine.id)}>Continue</AlertDialogAction>
                                                </AlertDialogFooter>
                                            </AlertDialogContent>
                                        </AlertDialog>

                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </div>
            </main>
        </div>
    );
}
