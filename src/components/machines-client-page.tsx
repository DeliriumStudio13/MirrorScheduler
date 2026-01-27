'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import type { Machine, Requirement } from '@/lib/types';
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
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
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

const machineSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  description: z.string().optional(),
});

function MachineForm({
  machine,
  onClose,
}: {
  machine?: Machine;
  onClose: () => void;
}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.infer<typeof machineSchema>>({
    resolver: zodResolver(machineSchema),
    defaultValues: machine ? { ...machine } : {
      name: '',
      description: '',
    },
  });

  const onSubmit = (data: z.infer<typeof machineSchema>) => {
    let machineData: Machine;

    if (machine) {
      // Update existing machine
      const docRef = doc(firestore, 'machines', machine.id);
      machineData = { ...machine, ...data };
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
      machineData = { ...data, id: newDocRef.id };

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
        <Label htmlFor="description">Description</Label>
        <Input id="description" {...register('description')} />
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

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingMachine(undefined);
    };

    const handleEdit = (machine: Machine) => {
        setEditingMachine(machine);
        setIsDialogOpen(true);
    };

    const handleDelete = async (machineId: string) => {
        const batch = writeBatch(firestore);

        // 1. Delete the machine document
        const machineRef = doc(firestore, 'machines', machineId);
        batch.delete(machineRef);

        // 2. Find and delete all related requirements
        const reqQuery = query(collection(firestore, 'requirements'), where('machineId', '==', machineId));
        const reqSnapshot = await getDocs(reqQuery);
        reqSnapshot.forEach(doc => batch.delete(doc.ref));

        // TODO: Also unschedule people from this machine
        
        batch.commit().then(() => {
            toast({ title: 'Success', description: 'Machine and its requirements deleted.' });
        }).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: machineRef.path,
                operation: 'delete',
            });
            errorEmitter.emit('permission-error', permissionError);
        });
    };

    return (
        <div className="flex h-screen w-full flex-col">
            <AppHeader />
            <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-bold font-headline">Manage Machines</h1>
                        <p className="text-muted-foreground">Add, edit, or remove machines. Requirements are managed on the main schedule page.</p>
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
                            <MachineForm machine={editingMachine} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Name</TableHead>
                                <TableHead>Description</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialMachines.map((machine) => (
                                <TableRow key={machine.id}>
                                    <TableCell className="font-medium">{machine.name}</TableCell>
                                    <TableCell className="text-muted-foreground">{machine.description}</TableCell>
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
                                                        This action cannot be undone. This will permanently delete this machine and all its daily requirements.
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
