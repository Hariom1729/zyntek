'use client';

import {
  formatRatePerSpaceUnit,
  formatSpaceArea,
  formatSpaceDimensions,
  squareFeet,
  type Position,
} from '@shared/space-utils';
import {useSpaceUnit} from './unit-context';

export function FacilityCapacityUnitBadge({
  positionCount,
  totalSqFt,
}: {
  positionCount:number;
  totalSqFt:number;
}) {
  const {unit}=useSpaceUnit();
  const readout=formatSpaceArea(totalSqFt,unit,positionCount);
  return <span className="sf-unit-readout tabular-nums">
    {readout} · {positionCount} bays mapped
  </span>;
}

export function UnitDimensionReadout({unit:pos}:{unit:Position}) {
  const {unit}=useSpaceUnit();
  const sqft=squareFeet(pos);
  return <div className="sf-map-unit-converted tabular-nums">
    <span>{formatSpaceArea(sqft,unit,1)}</span>
    <span>{formatSpaceDimensions(pos.width,pos.length,pos.height,unit)}</span>
    <span>{formatRatePerSpaceUnit(Math.round((pos.monthly??0)*100),sqft,unit)}</span>
  </div>;
}
