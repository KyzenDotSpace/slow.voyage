import { describe, expect, test } from 'bun:test'
import { type Friend, randomTrial, step, trial } from './friend-trials'
import { Flat } from './traffic-trials'

function passes({ car, users, seen }: ReturnType<typeof trial>) {
  expect(seen.touches).toBe(0)
  expect(car.hits).toBe(0)
  expect(seen.longest).toBeLessThan(2)
  for (const user of users) if (user.direction > 0) expect(car.s).toBeGreaterThan(user.s + 10)
}

describe('autodrive gets round a friend without touching or waiting', () => {
  const places: Record<string, Friend[]> = {
    'stopped in its lane': [{ ahead: 220 }],
    'stopped across the centre line': [{ ahead: 220, offset: 0 }],
    'stopped a little over the centre line': [{ ahead: 220, offset: -0.25 }],
    'stopped at the edge': [{ ahead: 220, offset: 1.4 }],
    'stopped on the other side': [{ ahead: 220, offset: -1 }],
    'stopped and facing it': [{ ahead: 220, direction: -1 }],
    'crawling along': [{ ahead: 150, speed: 5 }],
    'driving at half its pace': [{ ahead: 120, speed: 16 }],
    'parked with another right behind': [{ ahead: 220 }, { ahead: 229 }],
    'stopped with a second further on': [{ ahead: 220 }, { ahead: 330, offset: -1 }],
    'three stopped in a zigzag': [
      { ahead: 220 },
      { ahead: 300, offset: -1 },
      { ahead: 380, offset: 1 },
    ],
  }
  for (const [name, friends] of Object.entries(places)) {
    test(`${name}, on a flat straight`, () => passes(trial(friends, { make: Flat })))
    test.each(['highlands', 'forest', 'canyon'] as const)(`${name}, in the %s`, (landscape) =>
      passes(trial(friends, { settings: { landscape } })),
    )
  }
  test.each(['motorcycle', 'bus', 'pickup', 'supercar'] as const)('in a %s', (vehicle) =>
    passes(trial([{ ahead: 260 }], { settings: { vehicle }, speed: 22 })),
  )
  test.each(['rain', 'fog', 'storm'] as const)('in %s', (weather) =>
    passes(trial([{ ahead: 220 }], { settings: { weather }, speed: 20 })),
  )
})

test.each([
  ['hatchback', 2662, 8.9, -0.2, -0.8],
  ['hatchback', 2650, 12, -0.1, -1],
  ['motorcycle', 2655, 9, -0.3, -0.5],
  ['supercar', 2670, 10, -0.2, 0.2],
  ['bus', 2660, 13, -0.3, -0.4],
] as const)(
  'a %s at %d pulls past a friend %d m ahead near the centre line at %d without shuttling, from %d',
  (vehicle, start, ahead, theirs, mine) => {
    let turns = 0
    let heading = 1
    const result = trial([{ ahead, offset: theirs }], {
      settings: { vehicle, landscape: 'forest' },
      speed: 0,
      seconds: 16,
      start,
      offset: mine,
      watch: ({ car }) => {
        if (car.speed * heading > -0.4) return
        heading = -heading
        turns++
      },
    })
    expect(turns).toBeLessThanOrEqual(2)
    expect(result.seen.touches).toBe(0)
    expect(result.car.s).toBeGreaterThan(start + ahead + 10)
  },
)

test('autodrive moves off again when it starts right behind a parked friend', () =>
  passes(trial([{ ahead: 9 }], { speed: 0 })))

test.each([
  [0.2, 1.4],
  [0.3, 1.35],
  [1.3, 0.3],
  [1.7, 0.6],
  [1.7, 0.2],
  [0.2, -0.85],
])(
  'autodrive moves off with its nose beside a friend at %d while it stands at %d',
  (theirs, mine) => {
    for (const speed of [0, 0.7]) {
      const { car, users } = trial(
        [
          {
            ahead: 3.1,
            offset: theirs,
            speed,
            move: (friend, time) => {
              if (time > 2) friend.speed = 0
            },
          },
        ],
        { settings: { landscape: 'forest' }, start: 5766, speed: 0, seconds: 30, offset: mine },
      )
      expect(car.s).toBeGreaterThan((users[0]?.s ?? 0) + 10)
    }
  },
)

test.each([
  [2369, -0.61, 0.29, 2.76, -0.08],
  [8252, -0.4, 0.5, 3.43, -0.01],
  [1552, -0.24, 0.63, 2.97, -0.01],
  [5696.64, 0.056, 1.235, 3.064, 0.134],
  [537.714, 0.059, 1.23, 3.691, 0.147],
  [5074.268, -0.148, 0.98, 3.658, 0.099],
  [5054.855, -0.275, 0.842, 2.924, 0.129],
])(
  'autodrive at %d m backs up gently and gets round a friend beside its nose at %d of the lane',
  (start, theirs, mine, ahead, turned) => {
    const { car, users, seen } = trial([{ ahead, offset: theirs }], {
      settings: { landscape: 'forest' },
      start,
      speed: 0,
      seconds: 20,
      offset: mine,
      turned,
    })
    expect(car.s).toBeGreaterThan((users[0]?.s ?? 0) + 10)
    expect(seen.longest).toBeLessThan(3)
    expect(car.hits).toBe(0)
  },
)

test('autodrive at 290 km/h gets round a stopped friend it first sees 700 m ahead', () =>
  passes(trial([{ ahead: 700 }], { make: Flat, settings: { vehicle: 'supercar' }, speed: 80 })))

test('autodrive does not run into a friend who brakes hard in front of it', () => {
  const { seen, car } = trial(
    [
      {
        ahead: 45,
        speed: 30,
        move: (friend, time) => {
          if (time > 4) friend.speed = Math.max(0, friend.speed - 9 * step)
        },
      },
    ],
    { make: Flat, speed: 30 },
  )
  expect(seen.touches).toBe(0)
  expect(car.hits).toBe(0)
  expect(seen.longest).toBeLessThan(2)
})

test.each([
  ['hatchback', 0.95, -0.95, 10.4],
  ['hatchback', 0.8, -0.25, 14],
  ['touring', 0.95, -0.25, 16],
  ['motorcycle', 0.85, -1.1, 15],
  ['bus', 1.2, -0.05, 10],
] as const)(
  'a %s threads between friends who stand on both sides, at %d and at %d of the lane, %d m apart',
  (vehicle, one, two, apart) => {
    for (const ahead of [14, 120]) {
      const { car, users, seen } = trial(
        [
          { ahead, offset: one },
          { ahead: ahead + apart, offset: two },
        ],
        { make: Flat, settings: { vehicle }, speed: ahead > 100 ? 20 : 0, seconds: 30 },
      )
      expect(seen.touches).toBe(0)
      expect(seen.longest).toBeLessThan(4)
      expect(car.s).toBeGreaterThan((users[1]?.s ?? 0) + 10)
    }
  },
)

test('autodrive waits for a friend coming the other way before it passes a parked one', () => {
  const run = trial([{ ahead: 220 }, { ahead: 620, offset: -1, speed: 28, direction: -1 }], {
    make: Flat,
  })
  expect(run.seen.touches).toBe(0)
  expect(run.car.s).toBeGreaterThan((run.users[0]?.s ?? 0) + 10)
})

test('autodrive keeps clear of a friend who weaves across the road', () => {
  const { seen } = trial(
    [
      {
        ahead: 90,
        speed: 14,
        move: (friend, time) => {
          friend.offset = Math.sin(time * 0.7) * 2
        },
      },
    ],
    { make: Flat },
  )
  expect(seen.touches).toBe(0)
})

test.each([
  14, 29, 60, 62, 80, 117, 142, 152, 184, 464, 470, 593, 640, 725, 769, 810, 825, 201, 1111, 1134,
  1615, 1617, 1655, 3359, 4475, 4564, 1606, 4527, 1488,
])('autodrive gets through a road with friends who park, weave and stop (%i)', (seed) => {
  const { seen, car } = randomTrial(seed)
  expect(seen.touches).toBe(0)
  expect(car.hits).toBe(0)
  expect(seen.longest).toBeLessThan(6)
})

const lineUp = (count: number): Friend[] =>
  Array.from({ length: count }, (_, index) => ({ ahead: 14 * (index + 1), offset: 0 }))

test.each([
  [4, 'forest', 'touring'],
  [9, 'forest', 'touring'],
  [9, 'alpine', 'touring'],
  [9, 'canyon', 'bus'],
] as const)(
  'autodrive gets past a row of %d friends who stand 14 m apart, in the %s in a %s',
  (count, landscape, vehicle) => {
    const { car, users, seen } = trial(lineUp(count), {
      settings: { landscape, vehicle },
      speed: 0,
      seconds: 60,
      start: -14 * count,
      offset: 0,
    })
    expect(seen.touches).toBe(0)
    expect(car.hits).toBe(0)
    for (const user of users) expect(car.s).toBeGreaterThan(user.s + 10)
  },
)

const others = (count: number, different: number[]): Friend[] =>
  lineUp(count).map((friend, index) => ({ ...friend, rightHandDrive: different.includes(index) }))

test.each([
  ['everyone', [0, 1, 2, 3, 4]],
  ['only the last one', [4]],
] as const)('autodrive waits behind a row when %s drives on the other side', (_, different) => {
  const { car, users, seen } = trial(others(5, [...different]), {
    speed: 0,
    seconds: 60,
    start: -70,
    offset: 0,
  })
  expect(seen.touches).toBe(0)
  expect(car.s).toBeLessThan(users[0]?.s ?? 0)
})

test.each([400, 3000])(
  'autodrive waits behind a row while a friend from the other side is %d m down the road',
  (ahead) => {
    const far: Friend = { ahead, offset: 0, rightHandDrive: true }
    const { car, users, seen } = trial([...lineUp(5), far], {
      speed: 0,
      seconds: 60,
      start: -70,
      offset: 0,
    })
    expect(seen.touches).toBe(0)
    expect(car.s).toBeLessThan(users[0]?.s ?? 0)
  },
)

test('autodrive waits behind a row when the friend from the other side drives off ahead of it', () => {
  const friends = others(9, [0])
  const first = friends[0] as Friend
  first.move = (friend, time, car) => {
    if (time < 5) return
    friend.speed = Math.min(22, friend.speed + 4 * step)
    const aside = -2 * Math.sign(car.lane) - friend.offset
    friend.offset += Math.sign(aside) * Math.min(0.7 * step, Math.abs(aside))
  }
  const { car, users, seen } = trial(friends, { speed: 0, seconds: 75, start: -126, offset: 0 })
  expect(seen.touches).toBe(0)
  expect(car.s).toBeLessThan(users[1]?.s ?? 0)
})

test('a friend from the other side who appears halfway along the row does not change the pass', () => {
  const drive = (rightHandDrive: boolean) => {
    const start = -126
    const friends = lineUp(9)
    friends[4] = {
      ahead: 3000,
      offset: 0,
      move: (friend, _, car) => {
        if (car.s > start + 42) Object.assign(friend, { s: start + 70, rightHandDrive })
      },
    }
    const path: number[][] = []
    const { car, users, seen } = trial(friends, {
      speed: 0,
      seconds: 60,
      start,
      offset: 0,
      watch: ({ car, pilot }) => {
        if (car.s < 10) path.push([car.x, car.s, car.yaw, car.speed, pilot.overtake.cap])
      },
    })
    expect(seen.touches).toBe(0)
    for (const user of users) expect(car.s).toBeGreaterThan(user.s + 10)
    return path
  }
  expect(drive(true)).toEqual(drive(false))
})

test('a bus keeps clear of waiting friends while the one in front of them drives off', () => {
  const start = 4658
  const [last, middle, front] = lineUp(3) as [Friend, Friend, Friend]
  let leaving = false
  front.move = (friend, _, car) => {
    leaving ||= car.s > start + 7
    if (!leaving) return
    friend.speed = Math.min(8, friend.speed + 2 * step)
    friend.offset += Math.min(0.7 * step, car.lane - friend.offset)
  }
  const { car, users, seen } = trial([last, middle, front], {
    settings: { landscape: 'desert', vehicle: 'bus', seed: 918 },
    speed: 0,
    seconds: 40,
    start,
    offset: 0,
  })
  expect(seen.touches).toBe(0)
  for (const user of users.slice(0, 2)) expect(car.s).toBeGreaterThan(user.s + 10)
})
