import { Clock, Home, Pencil, Wallet } from 'lucide-react';

export const navItems = [
  { href: '/', label: 'Home', icon: Home },
  { href: '/hours', label: 'Hours', icon: Clock },
  { href: '/finance', label: 'Finance', icon: Wallet },
  { href: '/drawings', label: 'Drawings', icon: Pencil },
];

export function isNavActive(href: string, pathname: string) {
  return href === '/' ? pathname === '/' : pathname.startsWith(href);
}
