import {
  Baby, BookOpen, Briefcase, Car, CircleDot, Coffee, Dumbbell, Gift, GraduationCap, Heart, HeartPulse, House,
  Laptop, Leaf, Music, PawPrint, Plane, ShoppingCart, Star, Tag, Users, Utensils, Wallet, Wrench,
  type LucideIcon,
} from 'lucide-react';
import type { CSSProperties } from 'react';
import type { CategoryColor } from '../domain/types';

export const CATEGORY_ICONS: Record<string, LucideIcon> = {
  heart: Heart,
  home: House,
  briefcase: Briefcase,
  'shopping-cart': ShoppingCart,
  wallet: Wallet,
  'heart-pulse': HeartPulse,
  'circle-dot': CircleDot,
  tag: Tag,
  book: BookOpen,
  car: Car,
  dumbbell: Dumbbell,
  gift: Gift,
  graduation: GraduationCap,
  plane: Plane,
  music: Music,
  paw: PawPrint,
  baby: Baby,
  wrench: Wrench,
  star: Star,
  users: Users,
  utensils: Utensils,
  laptop: Laptop,
  coffee: Coffee,
  leaf: Leaf,
};

export function CategoryIcon({ icon, className }: { icon: string; className?: string }) {
  const Icon = CATEGORY_ICONS[icon] ?? Tag;
  return <Icon className={className} aria-hidden />;
}

export function catStyle(color: CategoryColor): CSSProperties {
  return { color: `var(--cat-${color})`, backgroundColor: `var(--cat-${color}-soft)` };
}

export function catColor(color: CategoryColor): string {
  return `var(--cat-${color})`;
}

export const COLOR_LABELS: Record<CategoryColor, string> = {
  violet: 'Violett', teal: 'Petrol', blue: 'Blau', orange: 'Orange', green: 'Grün', pink: 'Rosa',
  slate: 'Grau', amber: 'Bernstein', red: 'Rot', cyan: 'Cyan', lime: 'Limette', indigo: 'Indigo',
};
