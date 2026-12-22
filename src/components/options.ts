import { BusFront, CarFront, CarTaxiFront, Gauge, Motorbike, Truck, Zap } from 'lucide-react'

export const vehicles = [
  { id: 'touring', icon: CarFront },
  { id: 'roadster', icon: Gauge },
  { id: 'hatchback', icon: CarTaxiFront },
  { id: 'supercar', icon: Zap },
  { id: 'pickup', icon: Truck },
  { id: 'motorcycle', icon: Motorbike },
  { id: 'bus', icon: BusFront },
] as const
export const colors = [
  '#a3211b',
  '#f8f8f8',
  '#1f4f8f',
  '#6f8a77',
  '#b65a44',
  '#3b515c',
  '#c8aa66',
  '#343b39',
]
