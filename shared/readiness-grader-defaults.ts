export const GRADER_MARKETPLACES = [
  'Amazon',
  'Flipkart',
  'Meesho',
  'Myntra',
  'JioMart',
] as const;

export type GraderMarketplace = string;

export type GraderPillarId =
  | 'listingQuality'
  | 'dispatchSla'
  | 'rtoControl'
  | 'adsRoas'
  | 'warehouseSplit';

export type GraderInputs = {
  marketplaces: GraderMarketplace[];
  scores: Record<GraderPillarId, 1 | 2 | 3 | 4 | 5>;
};

export type GraderPillarOutput = {
  id: GraderPillarId;
  label: string;
  score: number;
  maxScore: number;
  level: 1 | 2 | 3 | 4 | 5;
  actionTitle: string;
  actionDetail: string;
  serviceHref: string;
};

export type GraderTier = 'Foundation' | 'Scaling' | 'Marketplace Leader';

export type GraderResult = {
  totalScore: number;
  tier: GraderTier;
  tierSummary: string;
  pillars: GraderPillarOutput[];
  topFixes: GraderPillarOutput[];
};

export type GraderCustomConfig = {
  marketplaces?: readonly string[];
  pillars?: readonly {
    id: GraderPillarId;
    label: string;
    question: string;
    lowHint: string;
    highHint: string;
    weight: number;
    actionTitle: string;
    actionDetailTemplate: string;
    serviceHref: string;
  }[];
  tierThresholds?: { leaderMin: number; scalingMin: number };
  tierSummaries?: { leader: string; scaling: string; foundation: string };
  levelLabels?: readonly string[];
};
