import { daysBetween } from "./dates.ts";
import type { DriveTimeProvider } from "./drive.ts";
import { type Plan, planTrip } from "./plan.ts";
import type { Issue, Place, Trip } from "./types.ts";

export const MAX_ROUNDS = 2;

export type SuggestForm = {
  interests: string;
  start: Place;
  end: Place;
  startDate: string;
  endDate: string;
  maxDriveHoursPerDay: number;
  budget?: number;
};

export type ProposedStop = { name: string; state: string; days: number; reason: string };
export type SuggestedStop = ProposedStop & { place: Place };
export type Rejection = { name: string; state: string; reason: string; code: string; why: string };
export type SuggestResponse = { accepted: SuggestedStop[]; rejected: Rejection[] };

// the trip without new stops, so the server knows how much room is left for them
export type Baseline = { days: number; cost: number; dayCost: number };

export function baselineOf(trip: Trip, plan: Plan | null): Baseline {
  return {
    days: plan?.schedule?.days.length ?? 1,
    cost: plan?.budget?.total ?? 0,
    dayCost: trip.costs.lodgingPerNight + trip.costs.foodPerDay,
  };
}

export type SuggestApiRequest = SuggestForm & {
  baseline: Baseline;
  previous?: { stops: ProposedStop[]; problems: string[] };
  existing?: { name: string; place: Place; days: number }[];
};

export type SuggestClient = (req: SuggestApiRequest) => Promise<SuggestResponse>;

export type Round = { round: number; response: SuggestResponse; trip: Trip; plan: Plan };

export const DEFAULT_COSTS: Trip["costs"] = {
  gasPrice: 3.5,
  mpg: 30,
  lodgingPerNight: 120,
  foodPerDay: 45,
};

export function draftTripFromSuggestion(form: SuggestForm, stops: SuggestedStop[]): Trip {
  const trip: Trip = {
    version: 1,
    id: crypto.randomUUID(),
    name: `${form.interests.slice(0, 40)} trip`,
    startDate: form.startDate,
    start: form.start,
    end: form.end,
    arriveBy: form.endDate,
    stops: stops.map((s) => ({
      id: crypto.randomUUID(),
      place: s.place,
      days: s.days,
      note: s.reason,
      suggested: true,
    })),
    orderMode: "optimized",
    rules: { maxDriveHoursPerDay: form.maxDriveHoursPerDay, shortHopHours: 3 },
    costs: { ...DEFAULT_COSTS },
  };
  if (form.budget !== undefined) trip.budget = form.budget;
  return trip;
}

const NO_STOPS: Issue = {
  level: "error",
  code: "no-stops",
  message: "None of the suggested stops could be used.",
};

const errorsOf = (plan: Plan) => plan.issues.filter((i) => i.level === "error");

function daysOver(r: Round): number {
  const end = r.plan.schedule?.endDate;
  return end ? Math.max(0, daysBetween(r.trip.arriveBy ?? end, end)) : Number.POSITIVE_INFINITY;
}

// fewest errors wins; ties go to the plan that overshoots the end date least
function closest(rounds: Round[]): Round {
  return rounds.reduce((best, r) => {
    const diff = errorsOf(r.plan).length - errorsOf(best.plan).length;
    return diff < 0 || (diff === 0 && daysOver(r) < daysOver(best)) ? r : best;
  });
}

export async function runSuggest(
  form: SuggestForm,
  client: SuggestClient,
  provider: DriveTimeProvider,
  onRound?: (round: Round) => void,
): Promise<{ rounds: Round[]; best: Round }> {
  const rounds: Round[] = [];
  let previous: SuggestApiRequest["previous"];
  const empty = draftTripFromSuggestion(form, []);
  const baseline = baselineOf(empty, planTrip(empty, await provider.table([form.start, form.end])));

  for (let n = 1; n <= MAX_ROUNDS; n++) {
    const response = await client(
      previous ? { ...form, baseline, previous } : { ...form, baseline },
    );
    const trip = draftTripFromSuggestion(form, response.accepted);
    const table = await provider.table([trip.start, ...trip.stops.map((s) => s.place), trip.end]);
    const plan = planTrip(trip, table);
    if (response.accepted.length === 0) plan.issues.unshift(NO_STOPS);
    if (table.notice)
      plan.issues.push({ level: "notice", code: "straight-line", message: table.notice });
    const round: Round = { round: n, response, trip, plan };
    rounds.push(round);
    onRound?.(round);

    const errors = errorsOf(round.plan);
    if (errors.length === 0) return { rounds, best: round };
    previous = {
      stops: response.accepted.map(({ name, state, days, reason }) => ({
        name,
        state,
        days,
        reason,
      })),
      problems: [...errors.map((e) => e.message), ...response.rejected.map((r) => r.why)]
        .slice(0, 20)
        .map((p) => p.slice(0, 500)),
    };
  }
  return { rounds, best: closest(rounds) };
}
