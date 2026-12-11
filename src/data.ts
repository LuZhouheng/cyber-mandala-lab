import {
  PLATFORMS, PROFILE, SELF, buildPortfolioGraph, computeWorkCuratorialWeight, getWorkMedia,
  type WorkCuratorialWeight, type WorkItem, type WorkMediaResolved,
} from '@shared/data/portfolio';
import {
  CREATOR_THESIS, DOMAIN_STRANDS, EVOLUTION_CHAPTERS, LINEAGE_STORIES, classifyWorkStrand, getWorkChapter, getWorkNarrative,
  type ChapterId, type DomainStrand, type EvolutionChapter, type StrandId, type WorkNarrative,
} from '@shared/data/narrative';

export { CREATOR_THESIS, DOMAIN_STRANDS, EVOLUTION_CHAPTERS, LINEAGE_STORIES, PLATFORMS, PROFILE, SELF };
export type { ChapterId, DomainStrand, EvolutionChapter, StrandId, WorkItem };

export const graph = buildPortfolioGraph();

export interface WorkEntry {
  work: WorkItem;
  index: number;
  media: WorkMediaResolved;
  narrative: WorkNarrative;
  weight: WorkCuratorialWeight;
  derivedStrand: StrandId;
  derivedChapter: ChapterId;
  toolLabels: string[];
  medialess: boolean;
}

const ASSET_BASE = import.meta.env.BASE_URL || './';
const withBase = (p?: string) => (p ? `${ASSET_BASE}${p.replace(/^\/+/, '')}` : undefined);

export const ENTRIES: WorkEntry[] = graph.worksSorted.map((work, index) => {
  const raw = getWorkMedia(work);
  const media: WorkMediaResolved = {
    clip: raw.clip
      ? { ...raw.clip, mp4: withBase(raw.clip.mp4)!, poster: withBase(raw.clip.poster)! }
      : undefined,
    image: withBase(raw.image),
    anim: withBase(raw.anim),
    cover: withBase(raw.cover),
    hasVideo: raw.hasVideo,
  };
  return {
    work,
    index,
    media,
    narrative: getWorkNarrative(work, graph),
    weight: computeWorkCuratorialWeight(work, graph),
    derivedStrand: classifyWorkStrand(work),
    derivedChapter: getWorkChapter(work),
    toolLabels: (work.t2 ?? []).map((id) => graph.toolById[id]?.label ?? id),
    medialess: !media.cover && !media.clip,
  };
});

export const WORK_COUNT = ENTRIES.length;
export const HIGHLIGHT_REEL: number[] = [...ENTRIES]
  .filter((e) => Boolean(e.media.clip))
  .sort((a, b) => (b.weight.tier === 'flagship' ? 1 : 0) - (a.weight.tier === 'flagship' ? 1 : 0) || b.weight.score - a.weight.score)
  .slice(0, 8)
  .map((e) => e.index);
const INDEX_BY_ID = new Map(ENTRIES.map((e) => [e.work.id, e.index]));
export const indexOfWork = (id: string) => INDEX_BY_ID.get(id) ?? -1;
export const pad2 = (n: number) => String(n).padStart(2, '0');
export const STRAND_ORDER: StrandId[] = ['ai-agent', 'spatial-3d', 'game-motion', 'field-cross'];
export const CHAPTER_BY_ID = Object.fromEntries(EVOLUTION_CHAPTERS.map((c) => [c.id, c])) as Record<ChapterId, EvolutionChapter>;

export interface ArmAnchor {
  index: number;
  code: string;
  label: string;
  labelZh: string;
  strandId?: StrandId;
  works: WorkEntry[];
  flagship: WorkEntry;
  years: string;
}

const flagshipOf = (list: WorkEntry[]) => [...list].sort((a, b) => b.weight.score - a.weight.score || b.work.t - a.work.t)[0] ?? ENTRIES[0];
const strandArm = (index: number, id: StrandId): ArmAnchor => {
  const s = DOMAIN_STRANDS[id];
  const works = ENTRIES.filter((e) => e.narrative.note.primaryStrand === id);
  return { index, code: `ARM ${pad2(index + 1)}`, label: s.enName.toUpperCase(), labelZh: s.name, strandId: id, works, flagship: flagshipOf(works), years: s.pivotYears.split('·')[0].trim() };
};
const chapterArm = (index: number, id: ChapterId): ArmAnchor => {
  const c = CHAPTER_BY_ID[id];
  const works = ENTRIES.filter((e) => e.narrative.note.chapterId === id);
  return { index, code: `ARM ${pad2(index + 1)}`, label: c.enTitle.split('—')[0].trim().toUpperCase(), labelZh: c.title, works, flagship: flagshipOf(works), years: c.years };
};

export const ARMS: ArmAnchor[] = [
  strandArm(0, 'ai-agent'),
  strandArm(1, 'spatial-3d'),
  strandArm(2, 'game-motion'),
  strandArm(3, 'field-cross'),
  chapterArm(4, 'ch-craft'),
  chapterArm(5, 'ch-agent'),
];

export const TAGLINE = PROFILE.tagline;

export function thesisLines(maxLen = 22): string[] {
  const lines: string[] = [];
  for (const part of CREATOR_THESIS.subheadline.split(/(?<=——|[，。：])/)) {
    const t = part.trim();
    if (!t) continue;
    for (let i = 0; i < t.length; i += maxLen) lines.push(t.slice(i, i + maxLen));
  }
  return lines;
}

export const workShortOf = (id: string) => {
  const i = indexOfWork(id);
  return i >= 0 ? ENTRIES[i].work.short || ENTRIES[i].work.title : id;
};

export const lineageOf = (id: string) =>
  (graph.adjacency[id] ?? [])
    .filter((e) => e.targetType === 'lineage')
    .map((e) => ({ targetId: e.targetId, label: e.label, direction: (e.direction ?? 'out') as 'in' | 'out', inferred: Boolean(e.inferred) }));

export const chapterStats = () =>
  EVOLUTION_CHAPTERS.map((chapter) => ({ chapter, count: ENTRIES.filter((e) => e.narrative.note.chapterId === chapter.id).length }));

export const strandStats = () =>
  STRAND_ORDER.map((id) => ({ strand: DOMAIN_STRANDS[id], count: ENTRIES.filter((e) => e.narrative.note.primaryStrand === id).length }));
