import { type DriveTable, type DriveTimeProvider, StraightLineProvider } from "../core/drive.ts";
import type { Leg, Place } from "../core/types.ts";

export type Matrix = { hours: (number | null)[][]; miles: (number | null)[][] };
export type MatrixFetcher = (places: Place[]) => Promise<Matrix>;

const key = (p: Place) => `${p.lat},${p.lon}`;

class MatrixTable implements DriveTable {
  private readonly index: Map<string, number>;
  private readonly matrix: Matrix;
  private readonly fallback = new StraightLineProvider();

  constructor(places: Place[], matrix: Matrix) {
    this.index = new Map(places.map((p, i) => [key(p), i]));
    this.matrix = matrix;
  }

  leg(from: Place, to: Place): Leg {
    if (key(from) === key(to)) return { hours: 0, miles: 0 };
    const i = this.index.get(key(from));
    const j = this.index.get(key(to));
    // a place added since this matrix was fetched; the next table replaces this estimate
    if (i === undefined || j === undefined) return this.fallback.leg(from, to);
    const hours = this.matrix.hours[i]?.[j];
    const miles = this.matrix.miles[i]?.[j];
    // null means OSRM found no road; the scheduler turns non-finite hours into a no-route error
    return { hours: hours ?? Number.POSITIVE_INFINITY, miles: miles ?? 0 };
  }
}

export class ApiProvider implements DriveTimeProvider {
  private readonly fetchMatrix: MatrixFetcher;
  private readonly fallback = new StraightLineProvider();

  constructor(fetchMatrix: MatrixFetcher) {
    this.fetchMatrix = fetchMatrix;
  }

  async table(places: Place[]): Promise<DriveTable> {
    const unique = [...new Map(places.map((p) => [key(p), p])).values()];
    if (unique.length < 2) return this.fallback;
    try {
      return new MatrixTable(unique, await this.fetchMatrix(unique));
    } catch (e) {
      return {
        leg: (a, b) => this.fallback.leg(a, b),
        notice: `${(e as Error).message} Using straight-line estimates (x1.3 at 55 mph) for drive times.`,
      };
    }
  }
}
