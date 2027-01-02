import { z } from 'zod'
import { acceptedSizes, journeyPickers, roomLimits, type ToRoom } from '../src/rooms/protocol'
import { cupSizes, raceGoals } from '../src/rooms/race'

const choices = z
  .record(
    z.string().max(roomLimits.text),
    z.union([z.string().max(roomLimits.text), z.number(), z.boolean()]),
  )
  .refine((record) => Object.keys(record).length <= 24)
const name = z.string().trim().min(1).max(roomLimits.name)
const rules = z.object({
  size: z.literal(acceptedSizes),
  journey: z.enum(journeyPickers),
  open: z.boolean(),
  contact: z.boolean(),
  autodrive: z.boolean(),
})

const message = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('hello'),
    world: choices,
    name,
    look: choices,
    edition: z.number().int().optional(),
    rules: rules.optional(),
  }),
  z.object({ type: z.literal('world'), world: choices }),
  z.object({ type: z.literal('look'), name, look: choices }),
  z.object({ type: z.literal('rules'), rules }),
  z.object({ type: z.literal('remove'), seat: z.number().int() }),
  z.object({ type: z.literal('clock'), asked: z.number() }),
  z.object({ type: z.literal('ready'), turn: z.number().int() }),
  z.object({
    type: z.literal('race'),
    plan: z.object({
      goal: z.literal(raceGoals),
      races: z.literal(cupSizes),
      sameCar: z.boolean(),
    }),
  }),
  z.object({ type: z.literal('again') }),
  z.object({ type: z.literal('finish'), time: z.number().positive() }),
  z.object({ type: z.literal('stop') }),
  z.object({ type: z.literal('gather') }),
  z.object({ type: z.literal('host'), seat: z.number().int() }),
])

export function readMessage(raw: string): ToRoom | null {
  if (raw.length > roomLimits.message) return null
  try {
    return message.safeParse(JSON.parse(raw)).data ?? null
  } catch {
    return null
  }
}
