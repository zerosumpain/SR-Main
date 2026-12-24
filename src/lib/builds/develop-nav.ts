// src/lib/builds/develop-nav.ts
//
// The rail across what is left of Develop: the backlog (what might be built),
// improvement (what the nightly run made and whether it is used), the workflow
// doctor (what broke and what it did about it) and every earlier build. What is
// being built now is on /releases/work.
//
// PURE. Structurally the shell's `ShellTab`, declared here so the domain layer
// never imports a UI module.

export interface DevelopRoomTab {
  id: 'work' | 'backlog' | 'improvement' | 'doctor' | 'builds';
  label: string;
  href: string;
}

export function developRooms(): DevelopRoomTab[] {
  return [
    { id: 'work', label: 'On the way', href: '/releases/work' },
    { id: 'backlog', label: 'Backlog', href: '/jkai/develop/backlog' },
    { id: 'improvement', label: 'Improvement', href: '/jkai/develop/improvement' },
    { id: 'doctor', label: 'Doctor', href: '/jkai/develop/doctor' },
    { id: 'builds', label: 'Earlier builds', href: '/jkai/builds' },
  ];
}
