
'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import type { Personnel, Skill } from '@/lib/types';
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
import { useFirestore, errorEmitter, FirestorePermissionError, useCollection, useMemoFirebase, useUser } from '@/firebase';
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

const personnelSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  skills: z.array(z.string()).min(1, { message: 'At least one skill is required.' }),
  shifts: z.coerce.number().min(0, { message: 'Shifts cannot be negative.' }),
  isActive: z.boolean(),
});

function PersonnelForm({
  person,
  skills,
  onClose,
}: {
  person?: Personnel;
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
  } = useForm<z.infer<typeof personnelSchema>>({
    resolver: zodResolver(personnelSchema),
    defaultValues: person || {
      name: '',
      skills: [],
      shifts: 5,
      isActive: true,
    },
  });

  const onSubmit = (data: z.infer<typeof personnelSchema>) => {
    if (person) {
      // Update existing personnel
      const docRef = doc(firestore, 'personnel', person.id);
      const personnelData: Personnel = { 
        ...person,
        ...data,
      };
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
      const personnelData: Personnel = {
        id: newDocRef.id,
        name: data.name,
        skills: data.skills,
        shifts: data.shifts,
        isActive: data.isActive,
        shiftCounts: { first: 0, second: 0 },
      };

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
            {skills.map((skill) => (
                <Controller
                    key={skill.id}
                    name="skills"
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
        {errors.skills && <p className="text-destructive text-sm">{errors.skills.message}</p>}
      </div>
       <div>
        <Label htmlFor="shifts">Weekly Shifts</Label>
        <Input id="shifts" type="number" {...register('shifts')} />
        {errors.shifts && <p className="text-destructive text-sm">{errors.shifts.message}</p>}
      </div>
      {person && (
        <div>
            <Label>Historical Shift Counts</Label>
            <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground">
                <span>First Shifts: {person.shiftCounts?.first || 0}</span>
                <span>Second Shifts: {person.shiftCounts?.second || 0}</span>
            </div>
        </div>
      )}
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
    const { user } = useUser();
    const { toast } = useToast();

    const skillsQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return collection(firestore, 'skills');
    }, [firestore, user]);
    const { data: skills, isLoading: isLoadingSkills } = useCollection<Skill>(skillsQuery);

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
    
    const handleFieldChange = (person: Personnel, field: 'isActive' | 'shifts', value: boolean | number) => {
        const docRef = doc(firestore, 'personnel', person.id);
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
                            <PersonnelForm person={editingPerson} skills={skills} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="w-[200px]">Name</TableHead>
                                <TableHead>Skills</TableHead>
                                <TableHead className="w-[100px]">Shifts</TableHead>
                                <TableHead>History (1st/2nd)</TableHead>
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
                                        <Input
                                            type="number"
                                            defaultValue={person.shifts}
                                            onBlur={(e) => {
                                                const val = parseInt(e.target.value, 10);
                                                if (person.shifts !== val && !isNaN(val)) {
                                                    handleFieldChange(person, 'shifts', val);
                                                }
                                            }}
                                            min={0}
                                            className="h-8 w-16"
                                        />
                                    </TableCell>
                                    <TableCell>
                                        {`${person.shiftCounts?.first || 0} / ${person.shiftCounts?.second || 0}`}
                                    </TableCell>
                                    <TableCell>
                                        <div className="flex items-center gap-2">
                                            <Switch
                                                checked={person.isActive}
                                                onCheckedChange={(checked) => handleFieldChange(person, 'isActive', checked)}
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

    
