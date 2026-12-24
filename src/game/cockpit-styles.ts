import type { DialKind, PaletteName } from './gauges'
import type { WheelStyle } from './steering-wheel'
import type { SupercarModel } from './supercars'
import { supercarTrims } from './supercars'
import type { TrimFinish } from './trim'
import type { Settings } from './world'

export type CarCockpitVehicle = 'touring' | 'roadster' | 'hatchback' | 'pickup' | 'supercar'

export interface GaugePlacement {
  kind: DialKind
  x: number
  y: number
  radius: number
  legend?: string
  branded?: boolean
}

export interface ReadoutPlacement {
  x: number
  y: number
  height: number
  digits: number
  shows: 'speed' | 'gear'
}

export interface ClusterSpec {
  palette: PaletteName
  width: number
  height: number
  hood: number
  dials: GaugePlacement[]
  readouts?: ReadoutPlacement[]
  bar?: { x: number; y: number; width: number; height: number }
}

export interface CockpitStyle {
  marque: string
  dash: TrimFinish
  upper: TrimFinish
  accent: TrimFinish | 'paint'
  pillar: TrimFinish
  lining?: TrimFinish
  door: TrimFinish
  stitch?: string
  ambient?: string
  cage?: boolean
  shifter: 'gated' | 'selector' | 'lever' | 'rugged' | 'sequential'
  stack: 'screen' | 'radio' | 'switches'
  vents: 'round' | 'slot'
  cluster: ClusterSpec
  centre?: GaugePlacement[]
  wheel: WheelStyle
  wheelDrop: number
  wheelReach: number
  wheelTilt: number
  lipDrop: number
}

const twin = (radius: number, gap: number): GaugePlacement[] => [
  { kind: 'revs', x: -gap, y: 0, radius },
  { kind: 'speed', x: gap, y: 0, radius, branded: true },
]

const touring: CockpitStyle = {
  marque: 'HALDEN',
  dash: { color: '#d9c9ad', grain: 'leather' },
  upper: { color: '#3b2a20', grain: 'leather' },
  accent: { color: '#6b3a1c', grain: 'wood' },
  pillar: { color: '#cbbda5', grain: 'plastic' },
  lining: { color: '#d8cab0', grain: 'woven' },
  door: { color: '#d9c9ad', grain: 'leather' },
  stitch: '#efe3cc',
  shifter: 'lever',
  stack: 'radio',
  vents: 'round',
  cluster: {
    palette: 'classic',
    width: 0.4,
    height: 0.15,
    hood: 0.035,
    dials: [
      { kind: 'temp', x: -0.163, y: -0.012, radius: 0.03 },
      ...twin(0.058, 0.068),
      { kind: 'fuel', x: 0.163, y: -0.012, radius: 0.03 },
    ],
  },
  wheel: {
    radius: 0.195,
    grip: 0.014,
    spokes: 'three',
    rim: '#6a3a1c',
    rimFinish: 'wood',
    spokeFinish: 'metal',
    hub: 'horn',
    badge: { text: 'H', shape: 'wings', enamel: '#173a5e', size: 0.05 },
  },
  wheelDrop: 0.33,
  wheelReach: 0.52,
  wheelTilt: 0.42,
  lipDrop: 0.27,
}

const roadster: CockpitStyle = {
  marque: 'LISCA',
  dash: { color: '#1f1f20', grain: 'leather' },
  upper: { color: '#1c1c1d', grain: 'leather' },
  accent: 'paint',
  pillar: { color: '#c7ccd0', grain: 'brushed' },
  door: { color: '#7a2a22', grain: 'leather' },
  stitch: '#c9443a',
  shifter: 'lever',
  stack: 'switches',
  vents: 'round',
  cluster: {
    palette: 'heritage',
    width: 0.3,
    height: 0.13,
    hood: 0.03,
    dials: twin(0.056, 0.068),
  },
  centre: [
    { kind: 'fuel', x: -0.075, y: 0, radius: 0.032 },
    { kind: 'temp', x: 0, y: 0, radius: 0.032 },
    { kind: 'temp', x: 0.075, y: 0, radius: 0.032, legend: 'OIL' },
  ],
  wheel: {
    radius: 0.185,
    grip: 0.012,
    spokes: 'four',
    rim: '#7a4520',
    rimFinish: 'wood',
    spokeFinish: 'metal',
    hub: 'horn',
    badge: { text: 'L', shape: 'roundel', enamel: '#9c1d1d', size: 0.046 },
  },
  wheelDrop: 0.32,
  wheelReach: 0.5,
  wheelTilt: 0.36,
  lipDrop: 0.27,
}

const hatchback: CockpitStyle = {
  marque: 'PICO',
  dash: { color: '#3c4044', grain: 'plastic' },
  upper: { color: '#2e3134', grain: 'plastic' },
  accent: { color: '#9aa1a6', grain: 'brushed' },
  pillar: { color: '#8f8a82', grain: 'plastic' },
  lining: { color: '#9d968b', grain: 'woven' },
  door: { color: '#3c4044', grain: 'plastic' },
  shifter: 'lever',
  stack: 'screen',
  vents: 'slot',
  cluster: {
    palette: 'modern',
    width: 0.34,
    height: 0.14,
    hood: 0.03,
    dials: twin(0.06, 0.085),
    readouts: [{ x: 0, y: -0.02, height: 0.016, digits: 1, shows: 'gear' }],
  },
  wheel: {
    radius: 0.18,
    grip: 0.016,
    spokes: 'three',
    rim: '#1b1c1e',
    rimFinish: 'leather',
    spokeFinish: 'trim',
    hub: 'airbag',
    badge: { text: 'PICO', shape: 'oval', enamel: '#1d1f22', size: 0.026 },
  },
  wheelDrop: 0.33,
  wheelReach: 0.5,
  wheelTilt: 0.38,
  lipDrop: 0.28,
}

const pickup: CockpitStyle = {
  marque: 'KESTREL',
  dash: { color: '#47423c', grain: 'plastic' },
  upper: { color: '#38342f', grain: 'plastic' },
  accent: { color: '#5d5a54', grain: 'brushed' },
  pillar: { color: '#756e63', grain: 'plastic' },
  lining: { color: '#8b8274', grain: 'woven' },
  door: { color: '#47423c', grain: 'plastic' },
  shifter: 'rugged',
  stack: 'screen',
  vents: 'slot',
  cluster: {
    palette: 'amber',
    width: 0.38,
    height: 0.15,
    hood: 0.04,
    dials: [
      { kind: 'fuel', x: -0.155, y: 0.025, radius: 0.026 },
      { kind: 'temp', x: -0.155, y: -0.035, radius: 0.026 },
      ...twin(0.058, 0.068),
      { kind: 'temp', x: 0.155, y: 0.025, radius: 0.026, legend: 'OIL' },
      { kind: 'fuel', x: 0.155, y: -0.035, radius: 0.026, legend: 'BAT' },
    ],
  },
  wheel: {
    radius: 0.2,
    grip: 0.019,
    spokes: 'four',
    rim: '#222120',
    rimFinish: 'leather',
    spokeFinish: 'trim',
    hub: 'airbag',
    badge: { text: 'KESTREL', shape: 'wordmark', enamel: '#222', size: 0.016 },
  },
  wheelDrop: 0.35,
  wheelReach: 0.5,
  wheelTilt: 0.5,
  lipDrop: 0.29,
}

const supercarWheel = (letter: string, enamel: string, stripe: string): WheelStyle => ({
  radius: 0.172,
  grip: 0.018,
  spokes: 'sport',
  rim: '#202022',
  rimFinish: 'suede',
  spokeFinish: 'trim',
  hub: 'airbag',
  flatBottom: true,
  stripe,
  paddles: true,
  badge: { text: letter, shape: 'shield', enamel, size: 0.044 },
})

const supercarBase = {
  stack: 'switches',
  vents: 'round',
  wheelDrop: 0.31,
  wheelReach: 0.5,
  wheelTilt: 0.3,
  lipDrop: 0.22,
} as const

const supercars: Record<SupercarModel, Omit<CockpitStyle, keyof typeof supercarBase>> = {
  classic: {
    marque: supercarTrims.classic.name.toUpperCase(),
    dash: { color: '#1e1e20', grain: 'leather' },
    upper: { color: '#232325', grain: 'leather' },
    accent: { color: '#b9bec2', grain: 'brushed' },
    pillar: { color: '#2e2b29', grain: 'plastic' },
    lining: { color: '#38342f', grain: 'woven' },
    door: { color: '#232325', grain: 'leather' },
    stitch: '#e0b81c',
    shifter: 'gated',
    cluster: {
      palette: 'racing',
      width: 0.34,
      height: 0.12,
      hood: 0.03,
      dials: [
        { kind: 'speed', x: -0.085, y: 0, radius: 0.052, branded: true },
        { kind: 'revs', x: 0.085, y: 0, radius: 0.052 },
        { kind: 'temp', x: 0, y: 0.028, radius: 0.024, legend: 'OIL' },
        { kind: 'fuel', x: 0, y: -0.03, radius: 0.024 },
      ],
    },
    wheel: supercarWheel('C', '#d9b21c', '#ffd400'),
  },
  grand: {
    marque: supercarTrims.grand.name.toUpperCase(),
    dash: { color: '#9a6338', grain: 'leather' },
    upper: { color: '#1d2836', grain: 'leather' },
    accent: { color: '#c4c9cd', grain: 'brushed' },
    pillar: { color: '#5b5650', grain: 'plastic' },
    lining: { color: '#696259', grain: 'woven' },
    door: { color: '#9a6338', grain: 'leather' },
    stitch: '#e6d6ba',
    ambient: '#8fbfff',
    shifter: 'selector',
    cluster: {
      palette: 'heritage',
      width: 0.36,
      height: 0.13,
      hood: 0.035,
      dials: [
        { kind: 'temp', x: -0.148, y: 0, radius: 0.028 },
        ...twin(0.056, 0.064),
        { kind: 'fuel', x: 0.148, y: 0, radius: 0.028 },
      ],
    },
    wheel: { ...supercarWheel('A', '#1f4f8f', '#d9d9d9'), spokes: 'three', flatBottom: false },
  },
  longtail: {
    marque: supercarTrims.longtail.name.toUpperCase(),
    dash: { color: '#2a2b2e', grain: 'carbon' },
    upper: { color: '#2d2e31', grain: 'suede' },
    accent: { color: '#303134', grain: 'carbon' },
    pillar: { color: '#393634', grain: 'plastic' },
    lining: { color: '#423d39', grain: 'woven' },
    door: { color: '#2d2e31', grain: 'suede' },
    stitch: '#f26a2e',
    ambient: '#ff7a3a',
    shifter: 'selector',
    cluster: {
      palette: 'modern',
      width: 0.34,
      height: 0.13,
      hood: 0.03,
      dials: [{ kind: 'revs', x: 0, y: 0, radius: 0.064, branded: true }],
      readouts: [
        { x: 0, y: -0.03, height: 0.017, digits: 3, shows: 'speed' },
        { x: -0.12, y: 0, height: 0.03, digits: 1, shows: 'gear' },
      ],
    },
    wheel: supercarWheel('S', '#e8e6df', '#f05a28'),
  },
  track: {
    marque: supercarTrims.track.name.toUpperCase(),
    dash: { color: '#2a2b2e', grain: 'carbon' },
    upper: { color: '#262729', grain: 'suede' },
    accent: { color: '#2e2f32', grain: 'carbon' },
    pillar: { color: '#302d2b', grain: 'plastic' },
    lining: { color: '#37332f', grain: 'woven' },
    door: { color: '#2a2b2e', grain: 'carbon' },
    stitch: '#ff3a26',
    cage: true,
    shifter: 'sequential',
    cluster: {
      palette: 'racing',
      width: 0.3,
      height: 0.11,
      hood: 0.028,
      dials: [],
      bar: { x: 0, y: 0.034, width: 0.24, height: 0.018 },
      readouts: [
        { x: -0.03, y: -0.012, height: 0.036, digits: 3, shows: 'speed' },
        { x: 0.095, y: -0.012, height: 0.04, digits: 1, shows: 'gear' },
      ],
    },
    wheel: supercarWheel('F', '#c8aa66', '#ff2a1a'),
  },
}

export function cockpitStyle(
  vehicle: CarCockpitVehicle,
  settings: Pick<Settings, 'supercarModel'>,
): CockpitStyle {
  if (vehicle === 'supercar') return { ...supercarBase, ...supercars[settings.supercarModel] }
  return { touring, roadster, hatchback, pickup }[vehicle]
}
