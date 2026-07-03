"use client";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";

interface TeamMember {
  name: string;
  initials: string;
  src: string;
}

const team: readonly TeamMember[] = [
  {
    name: "Ava Martinez",
    initials: "AM",
    src: "https://i.pravatar.cc/80?img=47",
  },
  {
    name: "Noah Patel",
    initials: "NP",
    src: "https://i.pravatar.cc/80?img=12",
  },
  {
    name: "Liam Chen",
    initials: "LC",
    src: "https://i.pravatar.cc/80?img=33",
  },
];

export default function AvatarDemo() {
  return (
    <div className="flex flex-col items-center gap-8">
      <div className="flex items-center gap-4">
        <Avatar className="size-12">
          <AvatarImage src="https://i.pravatar.cc/96?img=47" alt="Ava Martinez" />
          <AvatarFallback>AM</AvatarFallback>
        </Avatar>
        <Avatar className="size-12">
          <AvatarImage src="" alt="Sofia Rossi" />
          <AvatarFallback>SR</AvatarFallback>
        </Avatar>
      </div>

      <div className="flex items-center -space-x-3">
        {team.map((member) => (
          <Avatar key={member.name} className="size-10 ring-2 ring-background">
            <AvatarImage src={member.src} alt={member.name} />
            <AvatarFallback>{member.initials}</AvatarFallback>
          </Avatar>
        ))}
        <Avatar className="size-10 ring-2 ring-background">
          <AvatarFallback className="text-xs">+5</AvatarFallback>
        </Avatar>
      </div>
    </div>
  );
}
