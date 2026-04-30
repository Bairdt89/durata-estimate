import type { DefaultRateTable } from "@/types/estimate";

export const defaultRateTable: DefaultRateTable = {
  concretePerCy: 165,
  rebarPerTon: 1250,
  vaporBarrierPerSf: 0.22,
  rigidInsulationPerSf: 1.85,
  weldedWireFabricPerSf: 0.48,
  dowelEach: 8,
  anchorBoltEach: 18,
  waterstopPerLf: 7.5,
  keywayPerLf: 2.5,
  sawcutPerLf: 1.25,
  curingCompoundPerSf: 0.08,
  pumpMobilizationEach: 1200,
  laborRatePerHour: 72,
  equipmentAllowance: 0,
};

export const defaultRateLabels: {
  key: keyof DefaultRateTable;
  label: string;
  unit: string;
}[] = [
  { key: "concretePerCy", label: "Concrete", unit: "$/CY" },
  { key: "rebarPerTon", label: "Rebar", unit: "$/ton" },
  { key: "vaporBarrierPerSf", label: "Vapor barrier", unit: "$/SF" },
  { key: "rigidInsulationPerSf", label: "Rigid insulation", unit: "$/SF" },
  { key: "weldedWireFabricPerSf", label: "WWF", unit: "$/SF" },
  { key: "dowelEach", label: "Dowels", unit: "$/EA" },
  { key: "anchorBoltEach", label: "Anchor bolts", unit: "$/EA" },
  { key: "waterstopPerLf", label: "Waterstop", unit: "$/LF" },
  { key: "keywayPerLf", label: "Keyway", unit: "$/LF" },
  { key: "sawcutPerLf", label: "Sawcut", unit: "$/LF" },
  { key: "curingCompoundPerSf", label: "Curing compound", unit: "$/SF" },
  { key: "pumpMobilizationEach", label: "Pump mobilization", unit: "$/EA" },
  { key: "laborRatePerHour", label: "Labor rate", unit: "$/HR" },
  { key: "equipmentAllowance", label: "Equipment allowance", unit: "$" },
];
