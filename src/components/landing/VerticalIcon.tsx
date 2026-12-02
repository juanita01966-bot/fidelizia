import React from 'react';
import {
  Car,
  Coffee,
  Dumbbell,
  PawPrint,
  Scissors,
  ShoppingBag,
  Sparkles,
  Star,
  UtensilsCrossed,
} from 'lucide-react';
import type { StampIconId } from '@/lib/presets/business-verticals';

interface VerticalIconProps {
  iconId: StampIconId;
  className?: string;
}

export function VerticalIcon({ iconId, className = 'w-4 h-4' }: VerticalIconProps) {
  switch (iconId) {
    case 'coffee':
      return <Coffee className={className} />;
    case 'scissors':
      return <Scissors className={className} />;
    case 'sparkles':
      return <Sparkles className={className} />;
    case 'utensils':
      return <UtensilsCrossed className={className} />;
    case 'dumbbell':
      return <Dumbbell className={className} />;
    case 'shopping-bag':
      return <ShoppingBag className={className} />;
    case 'paw-print':
      return <PawPrint className={className} />;
    case 'car':
      return <Car className={className} />;
    case 'star':
    default:
      return <Star className={className} />;
  }
}
