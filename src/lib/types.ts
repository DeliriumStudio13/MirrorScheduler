export interface Machine {
  id: string;
  name: string;
  requiredSkills: string[];
  headcount: number;
}

export interface Personnel {
  id: string;
  name: string;
  skills: string[];
  isActive: boolean;
  avatarUrl?: string;
}

export interface Skill {
  id: string;
  name: string;
}

export type Schedule = {
  id: string; // e.g., "2024-W28"
  assignments: {
    [key: string]: string[]; // key: "machineId-dayIndex", value: array of personnelIds
  };
};

export type Day = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';
