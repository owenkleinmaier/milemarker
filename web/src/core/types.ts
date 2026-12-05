export type Place = { name: string; lat: number; lon: number; state: string };

export type Stop = {
  id: string;
  place: Place;
  days: number;
  earliest?: string;
  latest?: string;
  lodgingPerNight?: number;
  note?: string;
  suggested?: boolean;
};

export type Rules = { maxDriveHoursPerDay: number; shortHopHours: number };

export type Costs = {
  gasPrice: number | "live";
  mpg: number;
  lodgingPerNight: number;
  foodPerDay: number;
};

export type Trip = {
  version: 1;
  id: string;
  name: string;
  startDate: string;
  start: Place;
  end: Place;
  arriveBy?: string;
  budget?: number;
  stops: Stop[];
  orderMode: "manual" | "optimized";
  rules: Rules;
  costs: Costs;
};

export type Leg = { hours: number; miles: number };

export type Issue = {
  level: "error" | "warning" | "notice";
  code: string;
  message: string;
  dayDate?: string;
};
