import { z } from 'zod';
import { TIME_ZONES } from './timeZones.js';
import { TimeSchema } from './schedulesSchema.js';

export const TEMPERATURES = ['celsius', 'fahrenheit'] as const;
const Temperatures = z.enum(TEMPERATURES);


const TemperatureTapConfig = z.object({
  type: z.literal('temperature'),
  change: z.enum(['increment', 'decrement']),
  amount: z.number().min(0).max(10),
});

const AlarmTapConfig = z.object({
  type: z.literal('alarm'),
  behavior: z.enum(['snooze', 'dismiss']),
  snoozeDuration: z.number().min(60).max(600),
  inactiveAlarmBehavior: z.enum(['power', 'none'])
});

export const TapConfig = z.discriminatedUnion('type', [
  TemperatureTapConfig,
  AlarmTapConfig,
]);

export const GestureSchema = z.enum(['doubleTap', 'tripleTap', 'quadTap']);

const SideSettingsSchema = z.object({
  name: z.string().min(1).max(20),
  awayMode: z.boolean(),
  // Presence-driven nap mode: power on at a reasonable temperature when
  // someone settles in outside the scheduled window, off when they leave.
  napMode: z.object({
    enabled: z.boolean(),
    temperatureF: z.number().int().min(55).max(110),
    activateAfterSec: z.number().int().min(30).max(1800),
    deactivateAfterSec: z.number().int().min(60).max(3600),
  }),
  // Ambient compensation: user-defined rule table over room drift
  // (current ambient − evening baseline, °F). First rule whose
  // minDriftF <= drift wins; shiftF is applied to scheduled targets,
  // preheatMinutes powers on early when a rule matches.
  ambientCompensation: z.object({
    enabled: z.boolean(),
    rules: z.array(z.object({
      minDriftF: z.number().int().min(-20).max(20),
      shiftF: z.number().int().min(-10).max(10),
      preheatMinutes: z.number().int().min(0).max(120),
    })).max(12),
  }),
  scheduleOverrides: z.object({
    temperatureSchedules: z.object({
      disabled: z.boolean(),
      expiresAt: z.string(),
    }),
    alarm: z.object({
      disabled: z.boolean(),
      timeOverride: z.string(),
      expiresAt: z.string(),
    })
  }),
  taps: z.object({
    doubleTap: TapConfig,
    tripleTap: TapConfig,
    quadTap: TapConfig,
  })
}).strict();

export const SettingsSchema = z.object({
  id: z.string(),
  timeZone: z.enum(TIME_ZONES),
  left: SideSettingsSchema,
  right: SideSettingsSchema,
  primePodDaily: z.object({
    enabled: z.boolean(),
    time: TimeSchema,
  }),
  temperatureFormat: Temperatures,
  rebootDaily: z.boolean(),
}).strict();

export type SideSettings = z.infer<typeof SideSettingsSchema>;
export type Settings = z.infer<typeof SettingsSchema>;
export type Gesture = z.infer<typeof GestureSchema>
