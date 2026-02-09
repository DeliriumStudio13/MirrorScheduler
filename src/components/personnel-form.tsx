
'use client';

import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
import { doc, setDoc, collection } from 'firebase/firestore';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { DialogFooter, DialogClose } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Checkbox } from '@/components/ui/checkbox';
import type { Personnel, Skill } from '@/lib/types';


const personnelSchema = z.object({
  name: z.string().min(2, { message: 'Name must be at least 2 characters.' }),
  skills: z.array(z.string()).min(1, { message: 'At least one skill is required.' }),
  shifts: z.coerce.number().min(0, { message: 'Shifts cannot be negative.' }),
  isActive: z.boolean(),
});

export function PersonnelForm({ person, skills, onClose }: { person?: Personnel; skills: Skill[]; onClose: () => void; }) {
  const firestore = useFirestore();
  const { toast } = useToast();
  const { register, handleSubmit, control, formState: { errors } } = useForm<z.infer<typeof personnelSchema>>({
    resolver: zodResolver(personnelSchema),
    defaultValues: person || { name: '', skills: [], shifts: 5, isActive: true },
  });

  const currentYear = new Date().getFullYear().toString();

  const onSubmit = (data: z.infer<typeof personnelSchema>) => {
    if (person) {
      const docRef = doc(firestore, 'personnel', person.id);
      const personnelData: Personnel = { ...person, ...data };
      setDoc(docRef, personnelData, { merge: true }).catch((serverError) => {
        const permissionError = new FirestorePermissionError({ path: docRef.path, operation: 'update', requestResourceData: personnelData });
        errorEmitter.emit('permission-error', permissionError);
      });
      toast({ title: 'Success', description: 'Personnel updated.' });
    } else {
      const collectionRef = collection(firestore, 'personnel');
      const newDocRef = doc(collectionRef);
      const personnelData: Personnel = {
        id: newDocRef.id,
        name: data.name,
        skills: data.skills,
        shifts: data.shifts,
        isActive: data.isActive,
        shiftCounts: {}, // Initialize with an empty object for yearly counts
      };
      setDoc(newDocRef, personnelData).catch((serverError) => {
        const permissionError = new FirestorePermissionError({ path: newDocRef.path, operation: 'create', requestResourceData: personnelData });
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
          <Label>Historical Shift Counts ({currentYear})</Label>
          <div className="flex items-center gap-4 mt-2 text-sm text-muted-foreground">
            <span>First Shifts: {person.shiftCounts?.[currentYear]?.first || 0}</span>
            <span>Second Shifts: {person.shiftCounts?.[currentYear]?.second || 0}</span>
          </div>
        </div>
      )}
      <div className="flex items-center space-x-2 pt-2">
        <Controller
          name="isActive"
          control={control}
          render={({ field }) => <Switch id="isActive" checked={field.value} onCheckedChange={field.onChange} />}
        />
        <Label htmlFor="isActive">Active</Label>
      </div>
      <DialogFooter className='pt-4'>
        <DialogClose asChild><Button type="button" variant="secondary">Cancel</Button></DialogClose>
        <Button type="submit">Save</Button>
      </DialogFooter>
    </form>
  );
}
