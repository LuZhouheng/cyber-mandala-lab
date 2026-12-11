import rawData from './portfolio-raw.json';

export type WorkKind = 'art' | 'biz' | 'future';
export type CuratorialTier = 'flagship' | 'core' | 'study';

export interface WorkCuratorialWeight {
  tier: CuratorialTier;
  score: number;
  /** Normalized prominence [0..1] for continuous elevation / halo intensity */
  prominence: number;
  /** Recommended 3D architectural scale multiplier */
  scale: number;
}

export interface ExternalLink {
  label: string;
  url: string;
  note?: string;
}

export interface MediaClip {
  mp4: string;
  poster: string;
  src: string;
  tall: boolean;
}

export interface WorkItem {
  id: string;
  t: number;
  date: string;
  title: string;
  short: string;
  kind: WorkKind;
  med: string;
  weight?: CuratorialTier;
  img?: string;
  anim?: string;
  meta: [string, string][];
  ins?: string;
  sta?: string;
  see?: string;
  todo?: string;
  i?: string[];
  p?: string[];
  t2?: string[];
  s?: string[];
  web?: string[];
  ext?: ExternalLink[];
}

export interface InterestNode {
  id: string;
  label: string;
  q: string;
  src: string;
  img?: string;
}

export interface PersonNode {
  id: string;
  label: string;
  role: string;
  ext?: ExternalLink[];
}

export interface ToolNode {
  id: string;
  label: string;
}

export interface PlaceNode {
  id: string;
  label: string;
}

export interface LineageEdge {
  from: string;
  to: string;
  inferred: boolean;
}

export interface PlatformNode {
  id: string;
  label: string;
  url: string;
  stat: string;
  note: string;
  since?: number;
}

export interface SelfStatement {
  y: string;
  where: string;
  text: string;
  url: string;
  kind: string;
}

export interface SiteProfile {
  nameZh: string;
  nameEn: string;
  handle: string;
  email: string;
  tagline: string;
  roles: string[];
  brandColors: {
    mint: string;
    mintDeep: string;
    legacyMint: string;
  };
  disclaimer: string;
}

export interface WorkMediaResolved {
  clip?: MediaClip;
  image?: string;
  anim?: string;
  cover?: string;
  hasVideo: boolean;
}

export interface InterestStat {
  interest: InterestNode;
  works: WorkItem[];
  count: number;
  artCount: number;
  bizCount: number;
  artRatio: number;
  spanStart: number;
  spanEnd: number;
}

export interface EraGroup {
  id: string;
  label: string;
  yearRange: [number, number];
  works: WorkItem[];
}

export interface AdjacencyEdge {
  targetType: 'interest' | 'person' | 'tool' | 'place' | 'platform' | 'lineage';
  targetId: string;
  label: string;
  direction?: 'in' | 'out';
  inferred?: boolean;
}

export interface PortfolioGraph {
  worksSorted: WorkItem[];
  byId: Record<string, WorkItem>;
  interestById: Record<string, InterestNode>;
  personById: Record<string, PersonNode>;
  toolById: Record<string, ToolNode>;
  placeById: Record<string, PlaceNode>;
  platformById: Record<string, PlatformNode>;
  adjacency: Record<string, AdjacencyEdge[]>;
  interestStats: InterestStat[];
  lineageEdges: LineageEdge[];
  eraGroups: EraGroup[];
}

function prefixSlash(p: string): string {
  return p.startsWith('/') ? p : `/${p}`;
}

export const PROFILE: SiteProfile = {
  nameZh: '卢周亨',
  nameEn: 'LUZHOUHENG',
  handle: '@luzhouheng',
  email: 'luzhouheng@foxmail.com',
  tagline: '在探索编程和计算的过程中，我接近了心中的宗教体验。',
  roles: ['Media Artist', '3D & Motion Designer', 'AI-Native Creator'],
  brandColors: {
    mint: '#00E59B',
    mintDeep: '#00A870',
    legacyMint: '#36D394',
  },
  disclaimer:
    '视频片段与图文整理自 zhouheng.art 与公开平台（检索核对于 2026-12-05）；Vimeo 需登录的 K/DA 与 Cyber Buddha 视频片段暂用静帧占位。',
};

export const IMG_MAP: Record<string, string> = Object.fromEntries(
  Object.entries(rawData.IMG as Record<string, string>).map(([k, v]) => [k, prefixSlash(v)])
);

export const CLIPS_MAP: Record<string, MediaClip> = Object.fromEntries(
  Object.entries(rawData.CLIPS as Record<string, MediaClip>).map(([k, v]) => [
    k,
    {
      ...v,
      mp4: prefixSlash(v.mp4),
      poster: prefixSlash(v.poster),
    },
  ])
);

export const WORKS: WorkItem[] = (rawData.WORKS as WorkItem[]).map((w) => ({
  ...w,
  meta: (w.meta || []).map((pair) => [pair[0], pair[1]] as [string, string]),
}));

export const INTERESTS: InterestNode[] = rawData.INTERESTS as InterestNode[];
export const PEOPLE: PersonNode[] = rawData.PEOPLE as PersonNode[];

export const TOOLS: ToolNode[] = (rawData.TOOLS as [string, string][]).map(([id, label]) => ({
  id,
  label,
}));

export const PLACES: PlaceNode[] = (rawData.PLACES as [string, string][]).map(([id, label]) => ({
  id,
  label,
}));

export const LINEAGE: LineageEdge[] = (rawData.LINEAGE as string[][]).map((edge) => ({
  from: edge[0],
  to: edge[1],
  inferred: edge[2] === 'inf',
}));

export const PLATFORMS: PlatformNode[] = rawData.PLATFORMS as PlatformNode[];
export const SELF: SelfStatement[] = rawData.SELF as SelfStatement[];

export function getWorkMedia(work: WorkItem): WorkMediaResolved {
  const clip = CLIPS_MAP[work.id];
  const image = work.img ? IMG_MAP[work.img] : undefined;
  const anim = work.anim ? IMG_MAP[work.anim] : undefined;
  const cover = anim ?? clip?.poster ?? image;
  const hasExternalVideo = (work.ext || []).some((e) => /vimeo|bilibili/.test(e.url));
  return {
    clip,
    image,
    anim,
    cover,
    hasVideo: Boolean(clip) || hasExternalVideo,
  };
}

const DEFAULT_ERAS: { id: string; label: string; range: [number, number] }[] = [
  { id: 'era-2014', label: '2014–2017 · 国美新媒体与赛博造境', range: [2014, 2018] },
  { id: 'era-2018', label: '2018–2022 · 角色动态、IP 与三维工业化', range: [2018, 2023] },
  { id: 'era-2023', label: '2023–2026 · 手绘张力、IEG 与 AI-Native', range: [2023, 2030] },
];

export function buildPortfolioGraph(
  extraWorks: WorkItem[] = [],
  extraLineage: LineageEdge[] = []
): PortfolioGraph {
  const mergedMap = new Map<string, WorkItem>();
  for (const w of WORKS) mergedMap.set(w.id, w);
  for (const w of extraWorks) mergedMap.set(w.id, w);

  const worksSorted = Array.from(mergedMap.values()).sort((a, b) => a.t - b.t);
  const byId = Object.fromEntries(worksSorted.map((w) => [w.id, w]));
  const interestById = Object.fromEntries(INTERESTS.map((n) => [n.id, n]));
  const personById = Object.fromEntries(PEOPLE.map((n) => [n.id, n]));
  const toolById = Object.fromEntries(TOOLS.map((n) => [n.id, n]));
  const placeById = Object.fromEntries(PLACES.map((n) => [n.id, n]));
  const platformById = Object.fromEntries(PLATFORMS.map((n) => [n.id, n]));

  const adjacency: Record<string, AdjacencyEdge[]> = {};
  for (const w of worksSorted) {
    const list: AdjacencyEdge[] = [];
    for (const id of w.i || []) {
      const node = interestById[id];
      if (node) list.push({ targetType: 'interest', targetId: id, label: node.label });
    }
    for (const id of w.p || []) {
      const node = personById[id];
      if (node) list.push({ targetType: 'person', targetId: id, label: node.label });
    }
    for (const id of w.t2 || []) {
      const node = toolById[id];
      if (node) list.push({ targetType: 'tool', targetId: id, label: node.label });
    }
    for (const id of w.s || []) {
      const node = placeById[id];
      if (node) list.push({ targetType: 'place', targetId: id, label: node.label });
    }
    for (const id of w.web || []) {
      const node = platformById[id];
      if (node) list.push({ targetType: 'platform', targetId: id, label: node.label });
    }
    adjacency[w.id] = list;
  }

  const allLineage = [...LINEAGE, ...extraLineage].filter(
    (e) => Boolean(byId[e.from]) && Boolean(byId[e.to])
  );
  for (const edge of allLineage) {
    adjacency[edge.from].push({
      targetType: 'lineage',
      targetId: edge.to,
      label: byId[edge.to].short || byId[edge.to].title,
      direction: 'out',
      inferred: edge.inferred,
    });
    adjacency[edge.to].push({
      targetType: 'lineage',
      targetId: edge.from,
      label: byId[edge.from].short || byId[edge.from].title,
      direction: 'in',
      inferred: edge.inferred,
    });
  }

  const interestStats: InterestStat[] = INTERESTS.map((interest) => {
    const works = worksSorted.filter((w) => (w.i || []).includes(interest.id));
    const artCount = works.filter((w) => w.kind !== 'biz').length;
    const bizCount = works.length - artCount;
    return {
      interest,
      works,
      count: works.length,
      artCount,
      bizCount,
      artRatio: works.length ? artCount / works.length : 0,
      spanStart: works.length ? Math.floor(works[0].t) : 2014,
      spanEnd: works.length ? Math.floor(works[works.length - 1].t) : 2026,
    };
  })
    .filter((stat) => stat.count > 0)
    .sort((a, b) => b.count - a.count || b.artCount - a.artCount);

  const eraGroups: EraGroup[] = DEFAULT_ERAS.map((era) => ({
    id: era.id,
    label: era.label,
    yearRange: era.range,
    works: worksSorted.filter((w) => w.t >= era.range[0] && w.t < era.range[1]),
  }));

  return {
    worksSorted,
    byId,
    interestById,
    personById,
    toolById,
    placeById,
    platformById,
    adjacency,
    interestStats,
    lineageEdges: allLineage,
    eraGroups,
  };
}

const PRESTIGE_META_KEY = /展览|收藏|荣誉|演出|活动|认证/;
const PRESTIGE_META_VAL = /千万|推荐|提名|二等奖|中国美术学院|丽水|迷因城市|腾讯|Maxon|LOOPY|IEG/;
const PRESTIGE_TEXT_VAL = /千万|3000|传播/;

const TIER_SCALE_MAP: Record<CuratorialTier, number> = {
  flagship: 1.38,
  core: 1.0,
  study: 0.78,
};

/**
 * Derive curatorial significance purely from generic portfolio metadata,
 * media richness, narrative depth, and lineage graph connectivity (zero hardcoded work IDs).
 */
export function computeWorkCuratorialWeight(
  work: WorkItem,
  graph: PortfolioGraph
): WorkCuratorialWeight {
  let score = 0;

  if (Boolean(CLIPS_MAP[work.id])) {
    score += 2.8;
  }

  const narrativeDepth = [work.ins, work.sta, work.see].filter(Boolean).length;
  score += narrativeDepth * 1.1;

  const edges = graph.adjacency[work.id] || [];
  const lineageCount = edges.filter((edge) => edge.targetType === 'lineage').length;
  score += lineageCount >= 2 ? 2.4 : lineageCount === 1 ? 1.1 : 0;

  const meta = work.meta || [];
  const hasPrestigeMeta =
    meta.some(([key, value]) => PRESTIGE_META_KEY.test(key) || PRESTIGE_META_VAL.test(value)) ||
    Boolean(work.sta && PRESTIGE_TEXT_VAL.test(work.sta)) ||
    Boolean(work.see && PRESTIGE_TEXT_VAL.test(work.see));
  if (hasPrestigeMeta) {
    score += 2.2;
  }

  const interestCount = (work.i || []).length;
  score += interestCount >= 4 ? 1.5 : interestCount >= 2 ? 0.6 : 0;

  const roundedScore = Number(score.toFixed(1));
  const derivedTier: CuratorialTier =
    roundedScore >= 6.2 ? 'flagship' : roundedScore >= 3.5 ? 'core' : 'study';
  const tier = work.weight ?? derivedTier;

  return {
    tier,
    score: roundedScore,
    prominence: Math.min(1, Math.max(0, roundedScore / 12.2)),
    scale: TIER_SCALE_MAP[tier],
  };
}
