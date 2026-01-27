'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import type { Personnel } from '@/lib/types';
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
import { Switch } from '@/components/ui/switch';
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
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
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

const personnelSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  skills: z.array(z.string()).min(1, { message: 'At least one skill is required.' }),
  isActive: z.boolean(),
});

const ALL_SKILLS = ['milling', 'safety', 'laser-op', 'assembly'];

function PersonnelForm({
  person,
  onClose,
}: {
  person?: Personnel;
  onClose: () => void;
}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const {
    register,
    handleSubmit,
    control,
    formState: { errors },
  } = useForm<z.infer<typeof personnelSchema>>({
    resolver: zodResolver(personnelSchema),
    defaultValues: person || {
      name: '',
      skills: [],
      isActive: true,
    },
  });

  const onSubmit = (data: z.infer<typeof personnelSchema>) => {
    const personnelData = { ...data, id: person?.id || '' };

    if (person) {
      // Update existing personnel
      const docRef = doc(firestore, 'personnel', person.id);
      personnelData.id = person.id;
      setDoc(docRef, personnelData, { merge: true }).catch((serverError) => {
          const permissionError = new FirestorePermissionError({
              path: docRef.path,
              operation: 'update',
              requestResourceData: personnelData,
          });
          errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Personnel updated.' });
    } else {
      // Create new personnel
      const collectionRef = collection(firestore, 'personnel');
      const newDocRef = doc(collectionRef); // auto-generate ID
      personnelData.id = newDocRef.id;

      setDoc(newDocRef, personnelData).catch((serverError) => {
          const permissionError = new FirestorePermissionError({
              path: newDocRef.path,
              operation: 'create',
              requestResourceData: personnelData,
          });
          errorEmitter.emit('permission-error', permissionError);
      });

      toast({ title: 'Success', description: 'Personnel added.' });
    }
    onClose();
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="name">Name</Label>
        <Input id="name" {...register('name')} />
        {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
      </div>
      <div>
        <Label>Skills</Label>
        <div className="grid grid-cols-2 gap-2 mt-2">
            {ALL_SKILLS.map((skill) => (
                <Controller
                    key={skill}
                    name="skills"
                    control={control}
                    render={({ field }) => (
                        <div className="flex items-center space-x-2">
                            <Checkbox
                                id={skill}
                                checked={field.value?.includes(skill)}
                                onCheckedChange={(checked) => {
                                    const updatedSkills = checked
                                        ? [...(field.value || []), skill]
                                        : (field.value || []).filter((value) => value !== skill);
                                    field.onChange(updatedSkills);
                                }}
                            />
                            <label htmlFor={skill} className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                                {skill}
                            </label>
                        </div>
                    )}
                />
            ))}
        </div>
        {errors.skills && <p className="text-destructive text-sm">{errors.skills.message}</p>}
      </div>
      <div className="flex items-center space-x-2 pt-2">
        <Controller
          name="isActive"
          control={control}
          render={({ field }) => (
            <Switch id="isActive" checked={field.value} onCheckedChange={field.onChange} />
          )}
        />
        <Label htmlFor="isActive">Active</Label>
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

export function PersonnelClientPage({ initialPersonnel }: { initialPersonnel: Personnel[] }) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingPerson, setEditingPerson] = useState<Personnel | undefined>(undefined);
    const firestore = useFirestore();
    const { toast } = useToast();

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingPerson(undefined);
    };

    const handleEdit = (person: Personnel) => {
        setEditingPerson(person);
        setIsDialogOpen(true);
    };

    const handleDelete = (personId: string) => {
        const docRef = doc(firestore, 'personnel', personId);
        deleteDoc(docRef).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: docRef.path,
                operation: 'delete',
            });
            errorEmitter.emit('permission-error', permissionError);
        });
        toast({ title: 'Success', description: 'Personnel deleted.' });
    };
    
    const handleStatusChange = (person: Personnel, isActive: boolean) => {
        const docRef = doc(firestore, 'personnel', person.id);
        const updatedData = { ...person, isActive };
        setDoc(docRef, updatedData, { merge: true }).catch((serverError) => {
            const permissionError = new FirestorePermissionError({
                path: docRef.path,
                operation: 'update',
                requestResourceData: { isActive },
            });
            errorEmitter.emit('permission-error', permissionError);
        });
    }

    return (
        <div className="flex h-screen w-full flex-col">
            <AppHeader />
            <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-bold font-headline">Manage Personnel</h1>
                        <p className="text-muted-foreground">Add, edit, or remove personnel from your team.</p>
                    </div>
                    <Dialog open={isDialogOpen} onOpenChange={(isOpen) => {
                        if (!isOpen) handleDialogClose();
                        setIsDialogOpen(isOpen);
                    }}>
                        <DialogTrigger asChild>
                            <Button onClick={() => {
                                setEditingPerson(undefined);
                                setIsDialogOpen(true);
                            }}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Personnel
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{editingPerson ? 'Edit Personnel' : 'Add New Personnel'}</DialogTitle>
                            </DialogHeader>
                            <PersonnelForm person={editingPerson} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[200px]">Name</TableHead>
                                <TableHead>Skills</TableHead>
                                <TableHead className="w-[150px]">Status</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialPersonnel.map((person) => (
                                <TableRow key={person.id}>
                                    <TableCell className="font-medium">{person.name}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-wrap gap-1">
                                            {person.skills.map((skill) => (
                                                <Badge key={skill} variant="secondary">{skill}</Badge>
                                            ))}
                                        </div>
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                checked={person.isActive}
                                                onCheckedChange={(checked) => handleStatusChange(person, checked)}
                                                aria-readonly
                                            />
                                            <span className={person.isActive ? '' : 'text-muted-foreground'}>
                                                {person.isActive ? 'Active' : 'Inactive'}
                                            </span>
                                        </div>
                                    </TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(person)}>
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
                                                        This action cannot be undone. This will permanently delete this staff member.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={() => handleDelete(person.id)}>Continue</AlertDialogAction>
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
