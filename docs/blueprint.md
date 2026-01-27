# **App Name**: StaffPlan

## Core Features:

- Weekly Calendar Grid: Display a weekly calendar grid with machines as rows and days as columns, showing required headcount and assigned personnel.
- Personnel Pool: Display a panel with unassigned personnel as draggable chips/cards, showing name and key skills.
- Drag and Drop Scheduling: Allow drag and drop of personnel from the pool to specific machine/day cells, and back to the pool. Prevent assigning the same person to multiple machines on the same day.
- Skills Logic and Validation: Implement logic to determine personnel eligibility based on required skills for each machine. Block assignment of ineligible personnel.
- Auto-Assign: Automatically assign eligible, unassigned personnel to machines for the week, respecting skills, active status, and one-person-per-day rule. No LLM will be used as a tool to apply constraints and optimize the schedule.
- Firestore Integration: Store machines, personnel, requirements, and assignments data in Firestore collections.
- Authentication: Implement basic email/password authentication using Firebase Auth to protect schedules.

## Style Guidelines:

- Primary color: A calming blue (#64B5F6) to represent trust and efficiency.
- Background color: Light blue-gray (#ECEFF1), a very low saturation shade of the primary color.
- Accent color: A slightly desaturated cyan (#4DD0E1) for interactive elements and highlights, offering a good contrast against the primary.
- Body and headline font: 'PT Sans', a modern and slightly warm sans-serif suitable for both headlines and body text.
- Code font: 'Source Code Pro' for any displayed code snippets.
- Use clear, minimalist icons to represent skills and machine status, focusing on understandability.
- Maintain a clean and spacious layout with clear visual hierarchy, utilizing a grid system to align elements and improve readability.
- Implement subtle animations and transitions for drag-and-drop interactions and data updates to provide clear feedback to the user.