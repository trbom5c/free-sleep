import _ from 'lodash';
import { create } from 'zustand';
import { DailySchedule, DayOfWeek, Schedules } from '@api/schedulesSchema.ts';
import { DeepPartial } from 'ts-essentials';
import { AccordionExpanded } from './SchedulePage.types.ts';
import { DaysSelected } from './SchedulePage.types.ts';
import { useAppStore } from '@state/appStore.tsx';
import { LOWERCASE_DAYS } from './days';
import { isPowerScheduleDurationValid } from './scheduleValidation';



type Validations = {
  alarmTimeIsValid: boolean;
  // TODO: Validate temperature adjustments
  // temperatureAdjustmentsValid: boolean,
};

export const DEFAULT_DAYS_SELECTED: DaysSelected = {
  sunday: false,
  monday: false,
  tuesday: false,
  wednesday: false,
  thursday: false,
  friday: false,
  saturday: false,
};

const DEFAULT_VALIDATIONS: Validations = {
  alarmTimeIsValid: true,
  // temperatureAdjustmentsValid: true,
};

type ScheduleStore = {
  selectedDay: DayOfWeek;
  selectedDayIndex: number;
  selectDay: (selectedDayIndex: number) => void;
  reloadScheduleData: () => void;

  changesPresent: boolean,
  checkForChanges: () => void;
  setAccordionExpanded: (accordion: AccordionExpanded) => void;
  accordionExpanded: AccordionExpanded;

  validations: Validations;
  setValidations: (newValidations: DeepPartial<Validations>) => void;
  isValid: () => boolean;

  selectedSchedule: DailySchedule | undefined;
  updateSelectedSchedule: (dailySchedule: DeepPartial<DailySchedule>) => void;
  updateSelectedTemperatures: (temperatures: DailySchedule['temperatures']) => void;
  /** Per-day unsaved drafts: switching days preserves edits. */
  drafts: Partial<Record<DayOfWeek, DailySchedule>>;

  // Keep a copy of the original schedules
  originalSchedules: Schedules | undefined;
  setOriginalSchedules: (originalSchedules: Schedules) => void;

  selectedDays: Record<DayOfWeek, boolean>;
  toggleSelectedDay: (day: DayOfWeek) => void;
};

export const useScheduleStore = create<ScheduleStore>((set, get) => ({
  selectedDay: 'sunday',
  selectedDayIndex: 0,
  selectedSchedule: undefined,

  // Server data refreshed: drop all drafts and load the selected day.
  reloadScheduleData: () => {
    const { side } = useAppStore.getState();
    const { originalSchedules, selectedDay } = get();
    if (!originalSchedules) return;
    const selectedSchedule = originalSchedules[side][selectedDay];

    set({
      selectedDays: { ...DEFAULT_DAYS_SELECTED },
      accordionExpanded: undefined,
      validations: { ...DEFAULT_VALIDATIONS },
      selectedSchedule,
      drafts: {},
      changesPresent: false,
    });
  },

  // Switch days WITHOUT discarding edits: stash the current day's draft,
  // then load the target day's draft (or its saved schedule).
  selectDay: (newSelectedDayIndex) => {
    const { originalSchedules, selectedDay: currentDay, selectedSchedule, drafts } = get();
    if (!originalSchedules) return;
    const { side } = useAppStore.getState();
    const nextDay = LOWERCASE_DAYS[newSelectedDayIndex];
    if (nextDay === currentDay) return;
    const nextDrafts = { ...drafts };
    if (selectedSchedule && !_.isEqual(selectedSchedule, originalSchedules[side][currentDay])) {
      nextDrafts[currentDay] = selectedSchedule;
    } else {
      delete nextDrafts[currentDay];
    }
    set({
      selectedDay: nextDay,
      selectedDayIndex: newSelectedDayIndex,
      selectedSchedule: nextDrafts[nextDay] ?? originalSchedules[side][nextDay],
      drafts: nextDrafts,
    });
  },

  accordionExpanded: undefined,
  setAccordionExpanded: (accordionExpanded) => {
    // eslint-disable-next-line @typescript-eslint/no-unused-expressions
    get().accordionExpanded === accordionExpanded ? set({ accordionExpanded: undefined }) : set({ accordionExpanded });
  },

  validations: {
    alarmTimeIsValid: true,
  },
  setValidations: (newValidations) => {
    const { validations } = get();
    set({ validations: _.merge(validations, newValidations) });
  },
  isValid: () => {
    const { validations, selectedSchedule } = get();
    return _.every(validations)
      && !!selectedSchedule
      && isPowerScheduleDurationValid(selectedSchedule.power.on, selectedSchedule.power.off);
  },
  drafts: {},
  changesPresent: false,
  checkForChanges: () => {
    const { drafts, selectedDays } = get();
    set({ changesPresent: Object.keys(drafts).length > 0 || _.some(selectedDays, value => value === true) });
  },

  // Updating schedules (recorded as a draft for the selected day)
  updateSelectedSchedule: (newSelectedSchedule) => {
    const { selectedSchedule, selectedDay, originalSchedules, checkForChanges } = get();
    const { side } = useAppStore.getState();
    if (!selectedSchedule) return;
    const selectedScheduleCopy = _.cloneDeep(selectedSchedule);
    _.merge(selectedScheduleCopy, newSelectedSchedule);
    const drafts = { ...get().drafts };
    if (originalSchedules && _.isEqual(selectedScheduleCopy, originalSchedules[side][selectedDay])) {
      delete drafts[selectedDay];
    } else {
      drafts[selectedDay] = selectedScheduleCopy;
    }
    set({ selectedSchedule: selectedScheduleCopy, drafts });
    checkForChanges();
  },
  // Updating schedules - (Temperatures) - needs to replace the entire temperatures field instead of merging it
  updateSelectedTemperatures: (temperatures) => {
    const { selectedSchedule, selectedDay, originalSchedules, checkForChanges } = get();
    const { side } = useAppStore.getState();
    if (!selectedSchedule) return;
    const next = { ..._.cloneDeep(selectedSchedule), temperatures };
    const drafts = { ...get().drafts };
    if (originalSchedules && _.isEqual(next, originalSchedules[side][selectedDay])) {
      delete drafts[selectedDay];
    } else {
      drafts[selectedDay] = next;
    }
    set({ selectedSchedule: next, drafts });
    checkForChanges();
  },

  selectedDays: { ...DEFAULT_DAYS_SELECTED },
  toggleSelectedDay: (day) => {
    const { selectedDays, checkForChanges } = get();
    set({
      selectedDays: {
        ...selectedDays,
        [day]: !selectedDays[day],
      }
    });
    checkForChanges();
  },

  originalSchedules: undefined,
  setOriginalSchedules: (originalSchedules) => {
    const { side } = useAppStore.getState();
    const { selectedDay } = get();
    if (originalSchedules[side] === undefined) return;
    const selectedSchedule = _.cloneDeep(originalSchedules[side][selectedDay]);

    set({ originalSchedules, selectedSchedule });
  },
}));
