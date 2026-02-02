import { UserNav } from "@/components/user-nav";
import { Icons } from "@/components/icons";
import Link from "next/link";
import { Button } from "./ui/button";
import { cn } from "@/lib/utils";

export default function AppHeader({ className }: { className?: string }) {
  return (
    <header className={cn("sticky top-0 z-40 w-full border-b bg-background", className)}>
      <div className="container flex h-16 items-center space-x-4 sm:justify-between sm:space-x-0">
        <div className="flex items-center gap-6 md:gap-10">
          <a href="/" className="flex items-center space-x-2">
            <Icons.logo className="h-6 w-6 text-primary" />
            <span className="inline-block font-bold font-headline text-lg">Mirror Scheduler</span>
          </a>
          <nav className="hidden gap-4 md:flex">
            <Link href="/" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Schedule</Button>
            </Link>
            <Link href="/personnel" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Personnel</Button>
            </Link>
            <Link href="/machines" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Machines</Button>
            </Link>
            <Link href="/skills" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Skills</Button>
            </Link>
            <Link href="/crews" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Crews</Button>
            </Link>
            <Link href="/history" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">History</Button>
            </Link>
             <Link href="/auto-assign" passHref>
                <Button variant="link" className="p-0 text-muted-foreground hover:text-foreground">Auto-Assign</Button>
            </Link>
          </nav>
        </div>
        <div className="flex flex-1 items-center justify-end space-x-4">
          <nav className="flex items-center space-x-1">
            <UserNav />
          </nav>
        </div>
      </div>
    </header>
  );
}
