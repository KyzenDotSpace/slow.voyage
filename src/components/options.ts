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
import type { Drivetrain } from '../game/vehicles'
import type { Vehicle } from '../game/world'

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
  subtitle: landscapeProfiles[id].subtitle,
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
    description: 'Sweeping bends, tight corners and climbs. The road as it was made.',
  },
  {
    id: 'straight',
    label: 'Endless Straight',
    description:
      'No turns at all. The road holds its heading while hills, lakes and forests keep changing around you.',
  },
  {
    id: 'calm',
    label: 'Calm Drive',
    description:
      'Only long, wide curves and half as many walkers on the verge. Made for cruising and looking around.',
  },
] as const
export const roadWidths = [
  {
    id: 'narrow',
    label: 'Narrow',
    description: 'A tight country lane, three metres a side. Close to the verge and the rails.',
  },
  {
    id: 'normal',
    label: 'Normal',
    description: 'Four metres a side, with room around a bus or a supercar in its lane.',
  },
  {
    id: 'wide',
    label: 'Wide',
    description:
      'A broad highway, eleven metres across, with a paved shoulder outside each edge line.',
  },
] as const
export const steeringAssists = [
  {
    id: 'off',
    label: 'Free',
    description:
      'The steering answers with the same strength at any speed. A key turns the car as hard as the tyres allow, straight away.',
  },
  {
    id: 'light',
    label: 'Light assist',
    description:
      'At highway speed a tap only nudges the car within its lane and holding a key builds to full grip over about a second.',
  },
  {
    id: 'strong',
    label: 'Strong assist',
    description:
      'The calmest keys at speed. A tap drifts the car a hand width and a long hold eases into the bend.',
  },
] as const
export const driverAids = [
  {
    id: 'antilock',
    label: 'Antilock brakes (ABS)',
    description:
      'Keeps the wheels turning under hard braking so the car still steers. Without it a firm stop locks the wheels: the car slides straight on and needs about a quarter more road when dry and half as much again in the rain.',
  },
  {
    id: 'brakeDistribution',
    label: 'Brake force distribution (EBD)',
    description:
      'Shares the braking between the wheels by the weight each one carries. Without it the brakes split at a fixed ratio that holds the rear well back, so every stop takes about a tenth longer and the front wheels lock first.',
  },
  {
    id: 'tractionControl',
    label: 'Traction control (TCS)',
    description:
      'Eases the power when the driven wheels start to spin. Without it full throttle spins them up and smokes the tyres: a rear drive car swings its tail wide in a bend and a front drive car runs wide.',
  },
] as const
const vehicleTitles: Record<Vehicle, string> = {
  touring: 'The grand tourer',
  roadster: 'The roadster',
  hatchback: 'The city hatchback',
  supercar: 'The supercar',
  pickup: 'The trail pickup',
  motorcycle: 'The motorcycle',
  bus: 'The wanderer bus',
}
const drivenWheels: Record<Drivetrain, string> = {
  front: 'drives its front wheels',
  rear: 'drives its rear wheels',
  all: 'drives all four wheels',
}
export function drivetrainNote(vehicle: Vehicle, drivetrain: Drivetrain, car: string | null) {
  if (vehicle === 'motorcycle') return 'The motorcycle drives its rear wheel.'
  return `${car ? `The ${car}` : vehicleTitles[vehicle]} ${drivenWheels[drivetrain]}.`
}
