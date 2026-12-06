export const DUST_UNITS = 1e-8;

export function snapDustUnits(units: number): number {
  return Math.abs(units) < DUST_UNITS ? 0 : units;
}

export interface UnitMovement {
  date: string | Date;
  units: number;
  cost: number;
}

export interface AverageCostPosition {
  units: number;
  costBasis: number;
  avgCost: number;
}

function timeOf(movement: UnitMovement): number {
  return new Date(movement.date).getTime();
}

function acquisitionsFirst(a: UnitMovement, b: UnitMovement): number {
  return timeOf(a) - timeOf(b) || Number(b.units >= 0) - Number(a.units >= 0);
}

export function averageCostPosition(movements: UnitMovement[]): AverageCostPosition {
  let units = 0;
  let costBasis = 0;
  [...movements].sort(acquisitionsFirst).forEach((movement) => {
    if (movement.units >= 0) {
      units += movement.units;
      costBasis += movement.cost;
    } else {
      const heldUnits = Math.max(units, 0);
      const avgCost = heldUnits > 0 ? costBasis / heldUnits : 0;
      costBasis -= Math.min(-movement.units, heldUnits) * avgCost;
      units += movement.units;
    }
    units = snapDustUnits(units);
    if (units <= 0) costBasis = 0;
  });
  return { units, costBasis, avgCost: units > 0 ? costBasis / units : 0 };
}
