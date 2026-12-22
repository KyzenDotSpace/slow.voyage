import type { BikeVoice } from './bike-exhausts'
import { voice as bear650 } from './bike-voices/bear650'
import { voice as bullet350 } from './bike-voices/bullet350'
import { voice as bullet350ci } from './bike-voices/bullet350ci'
import { voice as bullet500 } from './bike-voices/bullet500'
import { voice as cb350 } from './bike-voices/cb350'
import { voice as classic350 } from './bike-voices/classic350'
import { voice as classic650 } from './bike-voices/classic650'
import { voice as continental650 } from './bike-voices/continental650'
import { voice as duke390 } from './bike-voices/duke390'
import { voice as fatboy114 } from './bike-voices/fatboy114'
import { voice as goan350 } from './bike-voices/goan350'
import { voice as guerrilla450 } from './bike-voices/guerrilla450'
import { voice as himalayan450 } from './bike-voices/himalayan450'
import { voice as hunter350 } from './bike-voices/hunter350'
import { voice as interceptor650 } from './bike-voices/interceptor650'
import { voice as meteor350 } from './bike-voices/meteor350'
import { voice as ninjazx10r } from './bike-voices/ninjazx10r'
import { voice as panigalev4 } from './bike-voices/panigalev4'
import { voice as r1300gs } from './bike-voices/r1300gs'
import { voice as rx100 } from './bike-voices/rx100'
import { voice as scram440 } from './bike-voices/scram440'
import { voice as shotgun650 } from './bike-voices/shotgun650'
import { voice as streettriple765 } from './bike-voices/streettriple765'
import { voice as supermeteor650 } from './bike-voices/supermeteor650'
import type { BrakeType } from './brakes'
import type { EngineSound } from './engine-sound'
import type { EngineProfile, TorqueCurve } from './powertrain'

export const bikeIds = [
  'bullet350',
  'bullet350ci',
  'bullet500',
  'classic350',
  'goan350',
  'hunter350',
  'meteor350',
  'scram440',
  'himalayan450',
  'guerrilla450',
  'interceptor650',
  'continental650',
  'bear650',
  'supermeteor650',
  'shotgun650',
  'classic650',
  'fatboy114',
  'panigalev4',
  'ninjazx10r',
  'streettriple765',
  'r1300gs',
  'duke390',
  'rx100',
  'cb350',
] as const
export type BikeId = (typeof bikeIds)[number]

export const bikeVoices: Record<BikeId, BikeVoice> = {
  bullet350,
  bullet350ci,
  bullet500,
  classic350,
  goan350,
  hunter350,
  meteor350,
  scram440,
  himalayan450,
  guerrilla450,
  interceptor650,
  continental650,
  bear650,
  supermeteor650,
  shotgun650,
  classic650,
  fatboy114,
  panigalev4,
  ninjazx10r,
  streettriple765,
  r1300gs,
  duke390,
  rx100,
  cb350,
}

export const royalEnfield = 'Royal Enfield'

export interface BikeSpec {
  maker: string
  name: string
  engine: string
  paint: string
  power: number
  mass: number
  topSpeed: number
  brakes: BrakeType
  lean?: number
  pull?: number
  stop?: number
  profile: EngineProfile
  sound: EngineSound
}

const curves = {
  thumper: [
    [0, 0.6],
    [0.2, 0.88],
    [0.45, 1.04],
    [0.6, 1.05],
    [0.8, 0.95],
    [0.95, 0.82],
    [1, 0.75],
    [1.02, 0],
  ],
  sherpa: [
    [0, 0.45],
    [0.25, 0.7],
    [0.5, 0.9],
    [0.7, 1.04],
    [0.85, 1.03],
    [1, 0.88],
    [1.02, 0],
  ],
  twin: [
    [0, 0.55],
    [0.2, 0.82],
    [0.4, 0.98],
    [0.6, 1.04],
    [0.8, 1],
    [1, 0.86],
    [1.02, 0],
  ],
  vtwin: [
    [0, 0.62],
    [0.15, 0.86],
    [0.35, 1.06],
    [0.6, 1.02],
    [0.85, 0.85],
    [1, 0.72],
    [1.02, 0],
  ],
  superbike: [
    [0, 0.25],
    [0.2, 0.45],
    [0.45, 0.72],
    [0.65, 0.92],
    [0.85, 1.08],
    [0.95, 1.04],
    [1, 0.92],
    [1.02, 0],
  ],
  twoStroke: [
    [0, 0.2],
    [0.3, 0.35],
    [0.55, 0.7],
    [0.75, 1.05],
    [0.9, 1],
    [1, 0.8],
    [1.02, 0],
  ],
} as const satisfies Record<string, TorqueCurve>

const thumperProfile = {
  idle: 1030,
  redline: 6100,
  cruiseShift: 2600,
  upshift: 5600,
  downshift: 1500,
  gearTops: [12.5, 19, 25, 30, 35],
  shiftSeconds: 0.16,
  launch: 0.32,
  revRate: 6,
  curve: curves.thumper,
} satisfies EngineProfile

const sherpaProfile = {
  idle: 1350,
  redline: 9000,
  cruiseShift: 3600,
  upshift: 8500,
  downshift: 2300,
  gearTops: [13, 20, 26.5, 32.5, 38.5, 45],
  shiftSeconds: 0.12,
  launch: 0.32,
  revRate: 12,
  curve: curves.sherpa,
} satisfies EngineProfile

const twinProfile = {
  idle: 1100,
  redline: 7500,
  cruiseShift: 3000,
  upshift: 7100,
  downshift: 1800,
  gearTops: [15, 23, 30, 37, 43, 50],
  shiftSeconds: 0.12,
  launch: 0.3,
  revRate: 10,
  curve: curves.twin,
} satisfies EngineProfile

const catalog: Record<BikeId, BikeSpec> = {
  bullet350: {
    maker: royalEnfield,
    name: 'Bullet 350',
    engine: '349 cc long-stroke single',
    paint: '#14161a',
    power: 15.1,
    mass: 195,
    topSpeed: 114,
    brakes: 'disc',
    profile: thumperProfile,
    sound: bikeVoices.bullet350.sound,
  },
  bullet350ci: {
    maker: royalEnfield,
    name: 'Bullet 350 Cast Iron',
    engine: '346 cc cast-iron pushrod single',
    paint: '#111214',
    power: 13.4,
    mass: 170,
    topSpeed: 110,
    brakes: 'drum',
    profile: {
      ...thumperProfile,
      idle: 700,
      redline: 5600,
      cruiseShift: 2300,
      upshift: 5200,
      downshift: 1300,
      gearTops: [11.5, 18.5, 25.5, 33],
      shiftSeconds: 0.2,
      revRate: 5,
    },
    sound: bikeVoices.bullet350ci.sound,
  },
  bullet500: {
    maker: royalEnfield,
    name: 'Bullet 500',
    engine: '499 cc long-stroke single',
    paint: '#0b0c0e',
    power: 20.3,
    mass: 195,
    topSpeed: 130,
    brakes: 'disc',
    profile: {
      ...thumperProfile,
      idle: 1000,
      redline: 5600,
      cruiseShift: 2300,
      upshift: 5200,
      downshift: 1300,
      gearTops: [13.5, 21, 28, 34.5, 40],
      launch: 0.3,
      revRate: 5.5,
    },
    sound: bikeVoices.bullet500.sound,
  },
  classic350: {
    maker: royalEnfield,
    name: 'Classic 350',
    engine: '349 cc long-stroke single',
    paint: '#5c0e0f',
    power: 15.1,
    mass: 195,
    topSpeed: 115,
    brakes: 'disc',
    profile: thumperProfile,
    sound: bikeVoices.classic350.sound,
  },
  goan350: {
    maker: royalEnfield,
    name: 'Goan Classic 350',
    engine: '349 cc long-stroke single',
    paint: '#2f7f86',
    power: 15.1,
    mass: 197,
    topSpeed: 113,
    brakes: 'disc',
    profile: thumperProfile,
    sound: bikeVoices.goan350.sound,
  },
  hunter350: {
    maker: royalEnfield,
    name: 'Hunter 350',
    engine: '349 cc long-stroke single',
    paint: '#b8141e',
    power: 15.1,
    mass: 181,
    topSpeed: 114,
    brakes: 'disc',
    lean: 42,
    profile: { ...thumperProfile, gearTops: [12, 18.5, 24.5, 30, 35] },
    sound: bikeVoices.hunter350.sound,
  },
  meteor350: {
    maker: royalEnfield,
    name: 'Meteor 350',
    engine: '349 cc long-stroke single',
    paint: '#4b1716',
    power: 15.1,
    mass: 191,
    topSpeed: 115,
    brakes: 'disc',
    lean: 41,
    profile: thumperProfile,
    sound: bikeVoices.meteor350.sound,
  },
  scram440: {
    maker: royalEnfield,
    name: 'Scram 440',
    engine: '443 cc air-oil cooled single',
    paint: '#3e6450',
    power: 18.7,
    mass: 187,
    topSpeed: 135,
    brakes: 'disc',
    profile: {
      ...thumperProfile,
      idle: 1000,
      redline: 6800,
      cruiseShift: 2800,
      upshift: 6300,
      downshift: 1600,
      gearTops: [12.5, 20, 27, 34, 41],
      revRate: 7,
    },
    sound: bikeVoices.scram440.sound,
  },
  himalayan450: {
    maker: royalEnfield,
    name: 'Himalayan 450',
    engine: '452 cc liquid-cooled single',
    paint: '#8a8a7e',
    power: 29.4,
    mass: 196,
    topSpeed: 150,
    brakes: 'disc',
    profile: sherpaProfile,
    sound: bikeVoices.himalayan450.sound,
  },
  guerrilla450: {
    maker: royalEnfield,
    name: 'Guerrilla 450',
    engine: '452 cc liquid-cooled single',
    paint: '#d9a21b',
    power: 29.4,
    mass: 185,
    topSpeed: 155,
    brakes: 'disc',
    profile: { ...sherpaProfile, gearTops: [13.5, 20.5, 27, 33.5, 39.5, 46] },
    sound: bikeVoices.guerrilla450.sound,
  },
  interceptor650: {
    maker: royalEnfield,
    name: 'Interceptor 650',
    engine: '648 cc parallel twin',
    paint: '#6a1518',
    power: 34.6,
    mass: 218,
    topSpeed: 165,
    brakes: 'disc',
    profile: twinProfile,
    sound: bikeVoices.interceptor650.sound,
  },
  continental650: {
    maker: royalEnfield,
    name: 'Continental GT 650',
    engine: '648 cc parallel twin',
    paint: '#1aa0c8',
    power: 34.6,
    mass: 214,
    topSpeed: 170,
    brakes: 'disc',
    profile: { ...twinProfile, gearTops: [15.5, 23.5, 31, 38, 44, 51] },
    sound: bikeVoices.continental650.sound,
  },
  bear650: {
    maker: royalEnfield,
    name: 'Bear 650',
    engine: '648 cc parallel twin',
    paint: '#eceef0',
    power: 34.9,
    mass: 216,
    topSpeed: 165,
    brakes: 'disc',
    stop: 1.19,
    profile: twinProfile,
    sound: bikeVoices.bear650.sound,
  },
  supermeteor650: {
    maker: royalEnfield,
    name: 'Super Meteor 650',
    engine: '648 cc parallel twin',
    paint: '#2a5a9e',
    power: 34.1,
    mass: 241,
    topSpeed: 160,
    brakes: 'disc',
    profile: { ...twinProfile, gearTops: [14.5, 22.5, 29.5, 36, 42, 49] },
    sound: bikeVoices.supermeteor650.sound,
  },
  shotgun650: {
    maker: royalEnfield,
    name: 'Shotgun 650',
    engine: '648 cc parallel twin',
    paint: '#15171a',
    power: 34.1,
    mass: 240,
    topSpeed: 160,
    brakes: 'disc',
    profile: { ...twinProfile, gearTops: [14.5, 22.5, 29.5, 36, 42, 49] },
    sound: bikeVoices.shotgun650.sound,
  },
  classic650: {
    maker: royalEnfield,
    name: 'Classic 650',
    engine: '648 cc parallel twin',
    paint: '#17918d',
    power: 34.1,
    mass: 243,
    topSpeed: 160,
    brakes: 'disc',
    profile: { ...twinProfile, gearTops: [14.5, 22.5, 29.5, 36, 42, 49] },
    sound: bikeVoices.classic650.sound,
  },
  fatboy114: {
    maker: 'Harley-Davidson',
    name: 'Fat Boy 114',
    engine: '1868 cc 45 degree V-twin',
    paint: '#0b0b0c',
    power: 69.3,
    mass: 317,
    topSpeed: 180,
    brakes: 'disc',
    pull: 1.15,
    lean: 26,
    profile: {
      idle: 900,
      redline: 5500,
      cruiseShift: 2200,
      upshift: 5100,
      downshift: 1300,
      gearTops: [17, 26, 35, 43, 51, 58],
      shiftSeconds: 0.2,
      launch: 0.32,
      revRate: 6,
      curve: curves.vtwin,
    },
    sound: bikeVoices.fatboy114.sound,
  },
  panigalev4: {
    maker: 'Ducati',
    name: 'Panigale V4 S',
    engine: '1103 cc Desmosedici V4',
    paint: '#c8102e',
    power: 158,
    mass: 195,
    topSpeed: 299,
    brakes: 'sport',
    profile: {
      idle: 1300,
      redline: 14500,
      cruiseShift: 5500,
      upshift: 14000,
      downshift: 3800,
      gearTops: [36, 48, 59, 69, 78, 86],
      shiftSeconds: 0.05,
      launch: 0.42,
      revRate: 22,
      curve: curves.superbike,
    },
    sound: bikeVoices.panigalev4.sound,
  },
  ninjazx10r: {
    maker: 'Kawasaki',
    name: 'Ninja ZX-10R',
    engine: '998 cc inline-four',
    paint: '#4fae2b',
    power: 149,
    mass: 207,
    topSpeed: 299,
    brakes: 'sport',
    profile: {
      idle: 1100,
      redline: 14000,
      cruiseShift: 5200,
      upshift: 13500,
      downshift: 3600,
      gearTops: [35, 47, 58, 68, 77, 85],
      shiftSeconds: 0.05,
      launch: 0.42,
      revRate: 22,
      curve: curves.superbike,
    },
    sound: bikeVoices.ninjazx10r.sound,
  },
  streettriple765: {
    maker: 'Triumph',
    name: 'Street Triple 765 RS',
    engine: '765 cc inline-triple',
    paint: '#a3121b',
    power: 95.6,
    mass: 188,
    topSpeed: 250,
    brakes: 'sport',
    profile: {
      idle: 1200,
      redline: 12650,
      cruiseShift: 4800,
      upshift: 12200,
      downshift: 3200,
      gearTops: [27, 38, 48, 57, 65, 72],
      shiftSeconds: 0.06,
      launch: 0.4,
      revRate: 18,
      curve: curves.superbike,
    },
    sound: bikeVoices.streettriple765.sound,
  },
  r1300gs: {
    maker: 'BMW',
    name: 'R 1300 GS',
    engine: '1300 cc boxer twin',
    paint: '#e6e6e2',
    power: 107,
    mass: 237,
    topSpeed: 225,
    brakes: 'sport',
    profile: {
      idle: 1000,
      redline: 9000,
      cruiseShift: 3400,
      upshift: 8600,
      downshift: 2200,
      gearTops: [20, 30, 40, 49, 57, 66],
      shiftSeconds: 0.08,
      launch: 0.36,
      revRate: 11,
      curve: curves.twin,
    },
    sound: bikeVoices.r1300gs.sound,
  },
  duke390: {
    maker: 'KTM',
    name: '390 Duke',
    engine: '399 cc liquid-cooled single',
    paint: '#f26b0f',
    power: 33,
    mass: 165,
    topSpeed: 170,
    brakes: 'disc',
    pull: 1.26,
    profile: {
      idle: 1500,
      redline: 10500,
      cruiseShift: 4200,
      upshift: 10000,
      downshift: 2700,
      gearTops: [17, 24.5, 31, 37, 43, 49],
      shiftSeconds: 0.08,
      launch: 0.36,
      revRate: 15,
      curve: curves.sherpa,
    },
    sound: bikeVoices.duke390.sound,
  },
  rx100: {
    maker: 'Yamaha',
    name: 'RX100',
    engine: '98 cc two-stroke single',
    paint: '#5e0f18',
    power: 8.2,
    mass: 103,
    topSpeed: 100,
    brakes: 'drum',
    profile: {
      idle: 1300,
      redline: 9000,
      cruiseShift: 4500,
      upshift: 8600,
      downshift: 3000,
      gearTops: [10, 16.5, 23, 29],
      shiftSeconds: 0.12,
      launch: 0.45,
      revRate: 16,
      curve: curves.twoStroke,
    },
    sound: bikeVoices.rx100.sound,
  },
  cb350: {
    maker: 'Honda',
    name: "H'ness CB350",
    engine: '348 cc long-stroke single',
    paint: '#4c1822',
    power: 15.5,
    mass: 181,
    topSpeed: 130,
    brakes: 'disc',
    profile: {
      ...thumperProfile,
      idle: 1000,
      redline: 6500,
      cruiseShift: 2700,
      upshift: 6000,
      downshift: 1600,
      gearTops: [13, 20, 27, 33, 39],
      revRate: 7,
    },
    sound: bikeVoices.cb350.sound,
  },
}

function geared(profile: EngineProfile): EngineProfile {
  const tops = profile.gearTops
  const narrowest = tops
    .slice(1)
    .reduce((least, top, index) => Math.min(least, (tops[index] ?? top) / top), 1)
  return {
    ...profile,
    downshift: Math.min(profile.downshift, profile.cruiseShift * narrowest * 0.86),
  }
}

export const bikes = Object.fromEntries(
  bikeIds.map((id) => [id, { ...catalog[id], profile: geared(catalog[id].profile) }]),
) as Record<BikeId, BikeSpec>

export const defaultBike: BikeId = 'bullet350'

export const bikeMakers = [...new Set(bikeIds.map((id) => bikes[id].maker))]

export function bikeName(id: BikeId) {
  const bike = bikes[id]
  return `${bike.maker} ${bike.name}`
}
