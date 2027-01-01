import { CheckSquare, Clock, FileText, Home, Pencil, Wallet } from 'lucide-react';

export const navItems = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/hours', label: 'Hours', icon: Clock },
  { href: '/tasks', label: 'Tasks', icon: CheckSquare },
  { href: '/notes', label: 'Notes', icon: FileText },
  { href: '/finance', label: 'Finance', icon: Wallet },
  { href: '/drawings', label: 'Drawings', icon: Pencil },
];

export function isNavActive(href: string, pathname: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
