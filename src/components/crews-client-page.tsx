'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2, Users } from 'lucide-react';
import type { Crew, Personnel, Machine } from '@/lib/types';
import AppHeader from '@/components/header';
import { Button } from '@/components/ui/button';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter, DialogClose } from '@/components/ui/dialog';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
import { doc, setDoc, deleteDoc, collection } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from './ui/badge';


const crewSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  personnelIds: z.array(z.string()).min(1, { message: 'At least one person is required.' }),
  preferredMachineId: z.string().optional(),
});

function CrewForm({
  crew,
  allPersonnel,
  allMachines,
  onClose,
}: {
  crew?: Crew;
  allPersonnel: Personnel[];
  allMachines: Machine[];
  onClose: () => void;
}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { register, handleSubmit, control, formState: { errors } } = useForm<z.infer<typeof crewSchema>>({
    resolver: zodResolver(crewSchema),
    defaultValues: crew || {
      name: '',
      personnelIds: [],
      preferredMachineId: '',
    },
  });

  const onSubmit = (data: z.infer<typeof crewSchema>) => {
    let crewData: Crew;

    if (crew) {
      const docRef = doc(firestore, 'crews', crew.id);
      crewData = { ...crew, ...data };
      setDoc(docRef, crewData, { merge: true }).catch((serverError) => {
          const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'update', requestResourceData: crewData });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Crew updated.' });
    } else {
      const collectionRef = collection(firestore, 'crews');
      const newDocRef = doc(collectionRef);
      crewData = { ...data, id: newDocRef.id };
      setDoc(newDocRef, crewData).catch((serverError) => {
          const permissionError = new FirestorePermissionError({ path: newDocRef.path, operation: 'create', requestResourceData: crewData });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Crew added.' });
    }
    onClose();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="name">Crew Name</Label>
        <Input id="name" {...register('name')} />
        {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
      </div>
       <div>
        <Label>Preferred Machine (Optional)</Label>
        <Controller
            name="preferredMachineId"
            control={control}
            render={({ field }) => (
                <Select onValueChange={field.onChange} defaultValue={field.value}>
                    <SelectTrigger>
                        <SelectValue placeholder="Select a machine" />
                    </SelectTrigger>
                    <SelectContent>
                        <SelectItem value="none">None</SelectItem>
                        {allMachines.map(machine => (
                            <SelectItem key={machine.id} value={machine.id}>{machine.name}</SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            )}
        />
      </div>
      <div>
        <Label>Personnel</Label>
        <Controller
            name="personnelIds"
            control={control}
            render={({ field }) => (
                <ScrollArea className="h-40 rounded-md border mt-2 p-2">
                    <div className="space-y-2">
                        {allPersonnel.map((person) => (
                            <div key={person.id} className="flex items-center space-x-2">
                                <Checkbox
                                    id={`person-${person.id}`}
                                    checked={field.value?.includes(person.id)}
                                    onCheckedChange={(checked) => {
                                        const updated = checked
                                            ? [...(field.value || []), person.id]
                                            : (field.value || []).filter((id) => id !== person.id);
                                        field.onChange(updated);
                                    }}
                                />
                                <label htmlFor={`person-${person.id}`} className="font-medium cursor-pointer">{person.name}</label>
                            </div>
                        ))}
                    </div>
                </ScrollArea>
            )}
        />
        {errors.personnelIds && <p className="text-destructive text-sm">{errors.personnelIds.message}</p>}
      </div>
      <DialogFooter className='pt-4'>
        <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
        <Button type="submit">Save Crew</Button>
      </DialogFooter>
    </form>
  );
}

export function CrewsClientPage({ initialCrews, allPersonnel, allMachines }: { initialCrews: Crew[], allPersonnel: Personnel[], allMachines: Machine[] }) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingCrew, setEditingCrew] = useState<Crew | undefined>(undefined);
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const personnelMap = Object.fromEntries(allPersonnel.map(p => [p.id, p]));
    const machineMap = Object.fromEntries(allMachines.map(m => [m.id, m]));

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingCrew(undefined);
    };

    const handleEdit = (crew: Crew) => {
        setEditingCrew(crew);
        setIsDialogOpen(true);
    };

    const handleDelete = (crewId: string) => {
        const docRef = doc(firestore, 'crews', crewId);
        deleteDoc(docRef).catch((serverError) => {
            const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'delete' });
            errorEmitter.emit('permission-error', permissionError);
        });
        toast({ title: 'Success', description: 'Crew deleted.' });
    };

    return (
        <div className="flex h-screen w-full flex-col">
            <AppHeader />
            <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-bold font-headline">Manage Crews</h1>
                        <p className="text-muted-foreground">Group personnel together to improve automated scheduling.</p>
                    </div>
                    <Dialog open={isDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) handleDialogClose(); setIsDialogOpen(isOpen); }}>
                        <DialogTrigger asChild>
                            <Button onClick={() => { setEditingCrew(undefined); setIsDialogOpen(true); }}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Crew
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{editingCrew ? 'Edit Crew' : 'Add New Crew'}</DialogTitle>
                            </DialogHeader>
                            <CrewForm crew={editingCrew} allPersonnel={allPersonnel} allMachines={allMachines} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Name</TableHead>
                                <TableHead>Members</TableHead>
                                <TableHead>Preferred Machine</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialCrews.map((crew) => (
                                <TableRow key={crew.id}>
                                    <TableCell className="font-medium">{crew.name}</TableCell>
                                    <TableCell>
                                        <div className='flex flex-wrap gap-1'>
                                            {crew.personnelIds.map(id => (
                                                <Badge key={id} variant="secondary">{(personnelMap[id] || {name: 'Unknown'}).name}</Badge>
                                            ))}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        {crew.preferredMachineId && (machineMap[crew.preferredMachineId] || {name: 'N/A'}).name}
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(crew)}>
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
                                                    <AlertDialogDescription>This will permanently delete the "{crew.name}" crew.</AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={() => handleDelete(crew.id)}>Delete</AlertDialogAction>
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
