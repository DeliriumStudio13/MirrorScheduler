'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import type { Machine, Skill } from '@/lib/types';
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
import { Badge } from '@/components/ui/badge';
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
import { useFirestore, errorEmitter, FirestorePermissionError, useCollection, useMemoFirebase } from '@/firebase';
import { doc, setDoc, deleteDoc, collection } from 'firebase/firestore';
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
import { Checkbox } from '@/components/ui/checkbox';
import { Loader2 } from 'lucide-react';

const machineSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  headcount: z.coerce.number().min(1, { message: 'Headcount must be at least 1.' }),
  requiredSkills: z.array(z.string()).min(1, { message: 'At least one skill is required.' }),
});

function MachineForm({
  machine,
  skills,
  onClose,
}: {
  machine?: Machine;
  skills: Skill[];
  onClose: () => void;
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
      headcount: 1,
      requiredSkills: [],
    },
  });

  const onSubmit = (data: z.infer<typeof machineSchema>) => {
    const machineData = { ...data, id: machine?.id || '' };

    if (machine) {
      // Update existing machine
      const docRef = doc(firestore, 'machines', machine.id);
      machineData.id = machine.id;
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
      // Create new machine
      const collectionRef = collection(firestore, 'machines');
      const newDocRef = doc(collectionRef); // auto-generate ID
      machineData.id = newDocRef.id;

      setDoc(newDocRef, machineData).catch((serverError) => {
          const permissionError = new FirestorePermissionError({
              path: newDocRef.path,
              operation: 'create',
              requestResourceData: machineData,
          });
          errorEmitter.emit('permission-error', permissionError);
      });

      toast({ title: 'Success', description: 'Machine added.' });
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
        <Label htmlFor="headcount">Required Headcount</Label>
        <Input id="headcount" type="number" {...register('headcount')} />
        {errors.headcount && <p className="text-destructive text-sm">{errors.headcount.message}</p>}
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
                                id={skill.id}
                                checked={field.value?.includes(skill.name)}
                                onCheckedChange={(checked) => {
                                    const updatedSkills = checked
                                        ? [...(field.value || []), skill.name]
                                        : (field.value || []).filter((value) => value !== skill.name);
                                    field.onChange(updatedSkills);
                                }}
                            />
                            <label htmlFor={skill.id} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                                {skill.name}
                            </label>
                        </div>
                    )}
                />
            ))}
        </div>
        {errors.requiredSkills && <p className="text-destructive text-sm">{errors.requiredSkills.message}</p>}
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
    const { toast } = useToast();

    const skillsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return collection(firestore, 'skills');
    }, [firestore]);
    const { data: skills, isLoading: isLoadingSkills } = useCollection<Skill>(skillsQuery);

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingMachine(undefined);
    };

    const handleEdit = (machine: Machine) => {
        setEditingMachine(machine);
        setIsDialogOpen(true);
    };

    const handleDelete = (machineId: string) => {
        const docRef = doc(firestore, 'machines', machineId);
        deleteDoc(docRef).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: docRef.path,
                operation: 'delete',
            });
            errorEmitter.emit('permission-error', permissionError);
        });
        toast({ title: 'Success', description: 'Machine deleted.' });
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
                        <p className="text-muted-foreground">Add, edit, or remove machines.</p>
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
                            <MachineForm machine={editingMachine} skills={skills} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[200px]">Name</TableHead>
                                <TableHead>Required Skills</TableHead>
                                <TableHead className="w-[150px]">Headcount</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialMachines.map((machine) => (
                                <TableRow key={machine.id}>
                                    <TableCell className="font-medium">{machine.name}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap gap-1">
                                            {machine.requiredSkills.map((skill) => (
                                                <Badge key={skill} variant="secondary">{skill}</Badge>
                                            ))}
                                        </div>
                                    </TableCell>
                                    <TableCell>{machine.headcount}</TableCell>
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
                                                        This action cannot be undone. This will permanently delete this machine.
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
