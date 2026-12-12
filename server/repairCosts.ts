import type { CostBreakdown } from '../src/types.ts';

export interface RepairCostEntry {
  key: string;
  deviceCategory: string;
  componentLabel: string;
  partsMinRm: number;
  partsMaxRm: number;
  labourMinRm: number;
  labourMaxRm: number;
  region: string;
  lastUpdated: string;
  assumptions: string;
  keywords: string[];
}

export const REPAIR_COST_DATABASE: RepairCostEntry[] = [
  // Automotive
  {
    key: 'car_serpentine_belt',
    deviceCategory: 'Car Engine',
    componentLabel: 'Serpentine / Drive Belt',
    partsMinRm: 45,
    partsMaxRm: 140,
    labourMinRm: 40,
    labourMaxRm: 90,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'OEM/aftermarket belt for common B/C-segment vehicles (e.g., Perodua, Proton, Toyota); excludes tensioner replacement.',
    keywords: ['serpentine', 'drive belt', 'v-belt', 'fan belt', 'belt squeal', 'belt slip'],
  },
  {
    key: 'car_belt_tensioner_pulley',
    deviceCategory: 'Car Engine',
    componentLabel: 'Belt Tensioner / Idler Pulley',
    partsMinRm: 120,
    partsMaxRm: 320,
    labourMinRm: 60,
    labourMaxRm: 140,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Standard pulley/tensioner assembly for mainstream passenger cars; excludes timing belt kit.',
    keywords: ['tensioner', 'idler', 'pulley'],
  },
  {
    key: 'car_alternator_bearing',
    deviceCategory: 'Car Engine',
    componentLabel: 'Alternator Bearing / Assembly',
    partsMinRm: 180,
    partsMaxRm: 650,
    labourMinRm: 80,
    labourMaxRm: 180,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Lower range reflects bearing/reconditioned unit; upper range reflects full aftermarket alternator replacement.',
    keywords: ['alternator'],
  },
  {
    key: 'car_water_pump',
    deviceCategory: 'Car Engine',
    componentLabel: 'Water Pump',
    partsMinRm: 150,
    partsMaxRm: 380,
    labourMinRm: 100,
    labourMaxRm: 220,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Includes coolant top-up and bleeding; excludes timing belt replacement if timing-driven.',
    keywords: ['water pump', 'coolant pump'],
  },
  {
    key: 'car_engine_internal_knock',
    deviceCategory: 'Car Engine',
    componentLabel: 'Engine Rod / Crankshaft Bearing',
    partsMinRm: 800,
    partsMaxRm: 3500,
    labourMinRm: 600,
    labourMaxRm: 1800,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Major engine teardown/overhaul estimate depending on crankshaft damage; requires physical teardown inspection.',
    keywords: ['rod knock', 'conrod', 'crankshaft', 'piston slap', 'internal engine'],
  },

  // Air Conditioner (HVAC)
  {
    key: 'ac_compressor_bearing',
    deviceCategory: 'Air Conditioner',
    componentLabel: 'AC Compressor Bearing / Compressor Unit',
    partsMinRm: 380,
    partsMaxRm: 950,
    labourMinRm: 150,
    labourMaxRm: 320,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: '1.0HP–2.0HP split unit or automotive AC compressor; includes vacuuming & refrigerant top-up.',
    keywords: ['compressor', 'ac compressor', 'compressor bearing'],
  },
  {
    key: 'ac_fan_motor',
    deviceCategory: 'Air Conditioner',
    componentLabel: 'AC Condenser / Blower Fan Motor',
    partsMinRm: 120,
    partsMaxRm: 280,
    labourMinRm: 60,
    labourMaxRm: 130,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Standard 1.0HP–1.5HP residential split-unit indoor blower or outdoor condenser fan motor.',
    keywords: ['fan motor', 'blower motor', 'condenser fan', 'blower'],
  },
  {
    key: 'ac_capacitor',
    deviceCategory: 'Air Conditioner',
    componentLabel: 'AC Start / Run Capacitor',
    partsMinRm: 30,
    partsMaxRm: 80,
    labourMinRm: 40,
    labourMaxRm: 80,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Common residential split-unit outdoor capacitor replacement during standard service call.',
    keywords: ['capacitor', 'humming', 'start relay'],
  },
  {
    key: 'ac_loose_mounting',
    deviceCategory: 'Air Conditioner',
    componentLabel: 'Loose Fan Blade / Mounting Bracket',
    partsMinRm: 0,
    partsMaxRm: 60,
    labourMinRm: 50,
    labourMaxRm: 100,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Re-tightening, balancing, or replacing rubber anti-vibration pads/fan blade clips.',
    keywords: ['bracket', 'mounting', 'fan blade', 'rattle', 'casing', 'vibration pad'],
  },

  // Washing Machine
  {
    key: 'washer_drum_bearing',
    deviceCategory: 'Washing Machine',
    componentLabel: 'Drum Bearing & Oil Seal Kit',
    partsMinRm: 80,
    partsMaxRm: 220,
    labourMinRm: 120,
    labourMaxRm: 260,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Front-load or top-load tub bearing & seal kit; excludes spider arm replacement if corroded.',
    keywords: ['drum bearing', 'tub bearing', 'washer bearing', 'spin bearing'],
  },
  {
    key: 'washer_drain_pump',
    deviceCategory: 'Washing Machine',
    componentLabel: 'Drain Pump / Impeller Obstruction',
    partsMinRm: 60,
    partsMaxRm: 160,
    labourMinRm: 60,
    labourMaxRm: 120,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Lower labour cost if only clearing a coin/debris obstruction; full range if pump motor requires replacement.',
    keywords: ['drain pump', 'pump', 'obstruction', 'impeller', 'coin'],
  },
  {
    key: 'washer_suspension_rods',
    deviceCategory: 'Washing Machine',
    componentLabel: 'Suspension Rods / Shock Absorbers',
    partsMinRm: 70,
    partsMaxRm: 180,
    labourMinRm: 70,
    labourMaxRm: 140,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Set of 2–4 damper rods/shocks for unbalanced drum knocking during spin cycle.',
    keywords: ['suspension', 'shock absorber', 'damper', 'unbalanced'],
  },

  // PC Fan / Small Appliance
  {
    key: 'pc_cooling_fan',
    deviceCategory: 'PC / Electronics',
    componentLabel: 'Cooling Fan / Sleeve Bearing',
    partsMinRm: 25,
    partsMaxRm: 120,
    labourMinRm: 30,
    labourMaxRm: 80,
    region: 'Malaysia (Klang Valley & Urban Reference)',
    lastUpdated: '2026-Q4',
    assumptions: 'Standard 120mm case/CPU fan or laptop cooling fan replacement; excludes GPU heatsink assembly.',
    keywords: ['pc fan', 'cooling fan', 'case fan', 'cpu fan', 'gpu fan', 'laptop fan'],
  },
];

export const COMPONENT_KEYS = REPAIR_COST_DATABASE.map((e) => e.key);

export function resolveCostBreakdown(
  componentKey: string,
  suspectedComponent: string,
  deviceCategory: string,
  fallbackPartsMin = 60,
  fallbackPartsMax = 200,
  fallbackLabourMin = 50,
  fallbackLabourMax = 120
): CostBreakdown {
  const normalizedKey = componentKey.trim().toLowerCase();
  let match = REPAIR_COST_DATABASE.find((entry) => entry.key === normalizedKey);

  if (!match) {
    const searchHaystack = `${suspectedComponent} ${deviceCategory}`.toLowerCase();
    match = REPAIR_COST_DATABASE.find((entry) =>
      entry.keywords.some((kw) => searchHaystack.includes(kw))
    );
  }

  if (match) {
    return {
      matchedDatabaseEntry: true,
      componentLabel: match.componentLabel,
      partsRm: { min: match.partsMinRm, max: match.partsMaxRm },
      labourRm: { min: match.labourMinRm, max: match.labourMaxRm },
      totalRm: {
        min: match.partsMinRm + match.labourMinRm,
        max: match.partsMaxRm + match.labourMaxRm,
      },
      region: match.region,
      lastUpdated: match.lastUpdated,
      assumptions: match.assumptions,
      disclaimer: 'Reference Malaysian repair range only — not a binding workshop quotation.',
    };
  }

  const pMin = Math.max(0, Math.round(fallbackPartsMin));
  const pMax = Math.max(pMin, Math.round(fallbackPartsMax));
  const lMin = Math.max(0, Math.round(fallbackLabourMin));
  const lMax = Math.max(lMin, Math.round(fallbackLabourMax));

  return {
    matchedDatabaseEntry: false,
    componentLabel: suspectedComponent || 'General Mechanical Inspection',
    partsRm: { min: pMin, max: pMax },
    labourRm: { min: lMin, max: lMax },
    totalRm: { min: pMin + lMin, max: pMax + lMax },
    region: 'Malaysia (General Estimate)',
    lastUpdated: '2026-Q4',
    assumptions: 'No exact component match in local price table; range reflects general inspection and standard part replacement.',
    disclaimer: 'Illustrative estimate only — confirm actual quote after physical inspection.',
  };
}
