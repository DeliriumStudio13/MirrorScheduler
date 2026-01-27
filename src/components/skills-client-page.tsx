'use client';

import { useState } from 'react';
import { PlusCircle, Edit, Trash2 } from 'lucide-react';
import type { Personnel, Skill, Requirement } from '@/lib/types';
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
import { doc, setDoc, deleteDoc, collection, getDocs, writeBatch, query, where, updateDoc } from 'firebase/firestore';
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
import { Loader2 } from 'lucide-react';

const skillSchema = z.object({
  name: z.string().min(2, { message: 'Skill name must be at least 2 characters.' }),
});

function SkillForm({
  skill,
  onClose,
}: {
  skill?: Skill;
  onClose: () => void;
}) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { register, handleSubmit, formState: { errors } } = useForm<z.infer<typeof skillSchema>>({
    resolver: zodResolver(skillSchema),
    defaultValues: skill || { name: '' },
  });
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleRename = async (skill: Skill, newName: string) => {
    // 1. Check if new name already exists
    const skillsQuery = query(collection(firestore, 'skills'), where('name', '==', newName));
    const existingSkillSnapshot = await getDocs(skillsQuery);
    if (!existingSkillSnapshot.empty) {
      toast({ variant: 'destructive', title: 'Error', description: `A skill named "${newName}" already exists.` });
      throw new Error('Skill already exists.');
    }

    const oldName = skill.name;

    // 2. Update requirements
    const requirementsRef = collection(firestore, 'requirements');
    const requirementsSnap = await getDocs(requirementsRef);
    const reqBatch = writeBatch(firestore);
    requirementsSnap.forEach(docSnap => {
      const requirement = docSnap.data() as Requirement;
      if (requirement.requiredSkills?.includes(oldName)) {
        const newSkills = requirement.requiredSkills.map(s => s === oldName ? newName : s);
        reqBatch.update(docSnap.ref, { requiredSkills: newSkills });
      }
    });
    await reqBatch.commit();

    // 3. Update personnel
    const personnelRef = collection(firestore, 'personnel');
    const personnelSnap = await getDocs(personnelRef);
    const personnelBatch = writeBatch(firestore);
    personnelSnap.forEach(docSnap => {
      const person = docSnap.data() as Personnel;
      if (person.skills?.includes(oldName)) {
        const newSkills = person.skills.map(s => s === oldName ? newName : s);
        personnelBatch.update(docSnap.ref, { skills: newSkills });
      }
    });
    await personnelBatch.commit();

    // 4. Update skill itself
    const skillRef = doc(firestore, 'skills', skill.id);
    await updateDoc(skillRef, { name: newName });
  };
  
  const onSubmit = (data: z.infer<typeof skillSchema>) => {
    setIsSubmitting(true);
    const skillData = { ...data, id: skill?.id || '' };

    if (skill) {
      // Update existing skill (rename)
      handleRename(skill, data.name)
        .then(() => {
          toast({ title: 'Success', description: 'Skill renamed.' });
          onClose();
        })
        .catch(err => {
          if (err.message !== 'Skill already exists.') {
            const permissionError = new FirestorePermissionError({
                path: `/skills/${skill.id}`,
                operation: 'update',
                requestResourceData: data,
            });
            errorEmitter.emit('permission-error', permissionError);
          }
        })
        .finally(() => setIsSubmitting(false));

    } else {
      // Create new skill
      const collectionRef = collection(firestore, 'skills');
      const newDocRef = doc(collectionRef);
      skillData.id = newDocRef.id;

      setDoc(newDocRef, skillData).then(() => {
        toast({ title: 'Success', description: 'Skill added.' });
        onClose();
      }).catch((serverError) => {
        const permissionError = new FirestorePermissionError({
            path: newDocRef.path,
            operation: 'create',
            requestResourceData: skillData,
        });
        errorEmitter.emit('permission-error', permissionError);
      }).finally(() => setIsSubmitting(false));
    }
  };

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
      <div>
        <Label htmlFor="name">Skill Name</Label>
        <Input id="name" {...register('name')} />
        {errors.name && <p className="text-destructive text-sm">{errors.name.message}</p>}
      </div>
      <DialogFooter className='pt-4'>
        <DialogClose asChild>
          <Button type="button" variant="secondary" disabled={isSubmitting}>Cancel</Button>
        </DialogClose>
        <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save
        </Button>
      </DialogFooter>
    </form>
  );
}

export function SkillsClientPage({ initialSkills }: { initialSkills: Skill[] }) {
    const [isDialogOpen, setIsDialogOpen] = useState(false);
    const [editingSkill, setEditingSkill] = useState<Skill | undefined>(undefined);
    const firestore = useFirestore();
    const { toast } = useToast();

    const handleDialogClose = () => {
        setIsDialogOpen(false);
        setEditingSkill(undefined);
    };

    const handleEdit = (skill: Skill) => {
        setEditingSkill(skill);
        setIsDialogOpen(true);
    };

    const handleDelete = async (skill: Skill) => {
        try {
            // Delete from requirements
            const requirementsRef = collection(firestore, 'requirements');
            const requirementsSnap = await getDocs(requirementsRef);
            const reqBatch = writeBatch(firestore);
            requirementsSnap.forEach(docSnap => {
                const requirement = docSnap.data() as Requirement;
                if (requirement.requiredSkills?.includes(skill.name)) {
                    const newSkills = requirement.requiredSkills.filter(s => s !== skill.name);
                    reqBatch.update(docSnap.ref, { requiredSkills: newSkills });
                }
            });
            await reqBatch.commit();
    
            // Delete from personnel
            const personnelRef = collection(firestore, 'personnel');
            const personnelSnap = await getDocs(personnelRef);
            const personnelBatch = writeBatch(firestore);
            personnelSnap.forEach(docSnap => {
                const person = docSnap.data() as Personnel;
                if (person.skills?.includes(skill.name)) {
                    const newSkills = person.skills.filter(s => s !== skill.name);
                    personnelBatch.update(docSnap.ref, { skills: newSkills });
                }
            });
            await personnelBatch.commit();
    
            // Delete skill itself
            const skillRef = doc(firestore, 'skills', skill.id);
            await deleteDoc(skillRef);

            toast({ title: 'Success', description: 'Skill deleted.' });

        } catch (error) {
            const permissionError = new FirestorePermissionError({
                path: `/skills/${skill.id}`,
                operation: 'delete',
            });
            errorEmitter.emit('permission-error', permissionError);
        }
    };

    return (
        <div className="flex h-screen w-full flex-col">
            <AppHeader />
            <main className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
                <div className="mb-6 flex items-center justify-between">
                    <div>
                        <h1 className="text-3xl font-bold font-headline">Manage Skills</h1>
                        <p className="text-muted-foreground">Add, edit, or remove skills available in the app.</p>
                    </div>
                    <Dialog open={isDialogOpen} onOpenChange={(isOpen) => {
                        if (!isOpen) handleDialogClose();
                        setIsDialogOpen(isOpen);
                    }}>
                        <DialogTrigger asChild>
                            <Button onClick={() => {
                                setEditingSkill(undefined);
                                setIsDialogOpen(true);
                            }}>
                                <PlusCircle className="mr-2 h-4 w-4" />
                                Add Skill
                            </Button>
                        </DialogTrigger>
                        <DialogContent>
                            <DialogHeader>
                                <DialogTitle>{editingSkill ? 'Edit Skill' : 'Add New Skill'}</DialogTitle>
                            </DialogHeader>
                            <SkillForm skill={editingSkill} onClose={handleDialogClose} />
                        </DialogContent>
                    </Dialog>
                </div>

                <div className="rounded-lg border">
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Name</TableHead>
                                <TableHead className="w-[120px] text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {initialSkills.map((skill) => (
                                <TableRow key={skill.id}>
                                    <TableCell className="font-medium">{skill.name}</TableCell>
                                    <TableCell className="text-right">
                                        <Button variant="ghost" size="icon" onClick={() => handleEdit(skill)}>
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
                                                        This will permanently delete the skill and remove it from all machines and personnel. This action cannot be undone.
                                                    </AlertDialogDescription>
                                                </AlertDialogHeader>
                                                <AlertDialogFooter>
                                                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                                                    <AlertDialogAction onClick={() => handleDelete(skill)}>Continue</AlertDialogAction>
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
