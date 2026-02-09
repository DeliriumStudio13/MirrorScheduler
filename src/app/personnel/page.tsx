
'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useCollection, useFirestore, useUser, useMemoFirebase, errorEmitter, FirestorePermissionError } from '@/firebase';
import { collection, query, orderBy, doc, setDoc, deleteDoc } from 'firebase/firestore';
import type { Personnel, Skill } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';

import AppHeader from '@/components/header';
import { Loader2, PlusCircle, Edit, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from '@/components/ui/alert-dialog';
import { Table, TableHeader, TableRow, TableHead, TableBody, TableCell } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Input } from '@/components/ui/input';
import { PersonnelForm } from '@/components/personnel-form';

export default function PersonnelPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();
  const { toast } = useToast();

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPerson, setEditingPerson] = useState<Personnel | undefined>(undefined);

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'personnel'), orderBy('name'));
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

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
    if (!firestore) return;
    const docRef = doc(firestore, 'personnel', personId);
    deleteDoc(docRef).catch((serverError) => {
      const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'delete' });
      errorEmitter.emit('permission-error', permissionError);
    });
    toast({ title: 'Success', description: 'Personnel deleted.' });
  };

  const handleFieldChange = (person: Personnel, field: 'isActive' | 'shifts', value: boolean | number) => {
    if (!firestore) return;
    const docRef = doc(firestore, 'personnel', person.id);
    const updatedData = { [field]: value };
    setDoc(docRef, updatedData, { merge: true }).catch((serverError) => {
      const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'update', requestResourceData: updatedData });
      errorEmitter.emit('permission-error', permissionError);
    });
  };

  const isLoading = isUserLoading || isLoadingPersonnel || isLoadingSkills;
  const currentYear = new Date().getFullYear().toString();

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
            <h1 className="text-3xl font-bold font-headline">Manage Personnel</h1>
            <p className="text-muted-foreground">Add, edit, or remove personnel from your team.</p>
          </div>
          <Dialog open={isDialogOpen} onOpenChange={(isOpen) => { if (!isOpen) handleDialogClose(); setIsDialogOpen(isOpen); }}>
            <DialogTrigger asChild>
              <Button onClick={() => { setEditingPerson(undefined); setIsDialogOpen(true); }}>
                <PlusCircle className="mr-2 h-4 w-4" />
                Add Personnel
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>{editingPerson ? 'Edit Personnel' : 'Add New Personnel'}</DialogTitle>
              </DialogHeader>
              <PersonnelForm person={editingPerson} skills={skills || []} onClose={handleDialogClose} />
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
                <TableHead>History (1st/2nd, {currentYear})</TableHead>
                <TableHead className="w-[150px]">Status</TableHead>
                <TableHead className="w-[120px] text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {(personnel || []).map((person) => (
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
                    {`${person.shiftCounts?.[currentYear]?.first || 0} / ${person.shiftCounts?.[currentYear]?.second || 0}`}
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
