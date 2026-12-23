import {
  BusFront,
  CarFront,
  CarTaxiFront,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudMoon,
  CloudRain,
  CloudSun,
  Gauge,
  History,
  Leaf,
  type LucideIcon,
  Moon,
  Motorbike,
  Mountain,
  Snowflake,
  Sun,
  Sunrise,
  Sunset,
  TreePalm,
  TreePine,
  Trees,
  Truck,
  Waves,
  Zap,
} from 'lucide-react'
import { type Landscape, landscapeIds, landscapeProfiles } from '../game/landscapes'

export { cameras } from '../game/settings'

const landscapeIcons: Record<Landscape, LucideIcon> = {
  highlands: Trees,
  alpine: Mountain,
  desert: Sun,
  forest: TreePine,
  canyon: Sunrise,
  fjord: Waves,
  jungle: TreePalm,
}
export const landscapes = landscapeIds.map((id) => ({
  id,
  title: landscapeProfiles[id].title,
  swatch: landscapeProfiles[id].swatch,
  icon: landscapeIcons[id],
}))
export const seasons = [
  { id: 'summer', label: 'Summer', icon: Sun },
  { id: 'autumn', label: 'Autumn', icon: Leaf },
  { id: 'winter', label: 'Winter', icon: Snowflake },
] as const
export const weather = [
  { id: 'clear', label: 'Clear', icon: Sun },
  { id: 'overcast', label: 'Overcast', icon: Cloud },
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'storm', label: 'Storm', icon: CloudLightning },
  { id: 'fog', label: 'Fog', icon: CloudFog },
] as const
export const roadWear = [
  { id: 'fresh', label: 'Freshly laid' },
  { id: 'worn', label: 'Well travelled' },
  { id: 'broken', label: 'Potholed' },
] as const
export const qualities = [
  { id: 'low', label: 'Easy on the engine' },
  { id: 'high', label: 'Full beauty' },
  { id: 'ultra', label: 'Ultra' },
] as const
export const life = [
  { id: 'none', label: 'Empty' },
  { id: 'quiet', label: 'Quiet' },
  { id: 'lively', label: 'Lively' },
] as const
export const traffic = [
  { id: 'off', label: 'None' },
  { id: 'light', label: 'Light' },
  { id: 'normal', label: 'Steady' },
] as const
export const daylight = [
  { id: 'dawn', label: 'Dawn', icon: Sunrise, mood: 'First light' },
  { id: 'day', label: 'Daylight', icon: CloudSun, mood: 'A clear afternoon' },
  { id: 'sunset', label: 'Golden hour', icon: Sunset, mood: 'The golden hour' },
  { id: 'dusk', label: 'Dusk', icon: CloudMoon, mood: 'The blue hour' },
  { id: 'night', label: 'Night', icon: Moon, mood: 'Under the stars' },
  { id: 'cycle', label: 'Live sky', icon: History, mood: 'A whole day, passing' },
] as const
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
export const roadModes = [
  {
    id: 'winding',
    label: 'Winding Roads',
  },
  {
    id: 'straight',
    label: 'Endless Straight',
  },
  {
    id: 'calm',
    label: 'Calm Drive',
  },
] as const
export const roadWidths = [
  {
    id: 'narrow',
    label: 'Narrow',
  },
  {
    id: 'normal',
    label: 'Normal',
  },
  {
    id: 'wide',
    label: 'Wide',
  },
] as const
export const steeringAssists = [
  {
    id: 'off',
    label: 'Free',
  },
  {
    id: 'light',
    label: 'Light assist',
  },
  {
    id: 'strong',
    label: 'Strong assist',
  },
] as const
export const driverAids = [
  {
    id: 'antilock',
    label: 'Antilock brakes (ABS)',
  },
  {
    id: 'brakeDistribution',
    label: 'Brake force distribution (EBD)',
  },
  {
    id: 'tractionControl',
    label: 'Traction control (TCS)',
  },
] as const
