/**
 * shared/data/narrative.ts — Wave 7 · 策展叙事层（Curatorial Narrative Layer）
 *
 * 事实来源只有两处：./portfolio-raw.json（经 ./portfolio 导出），以及卢周亨本人的明确陈述——
 * 今天他聚焦 AI Agent 在创意、3D、游戏与开发中的应用，持续探索新方向、吸收跨学科知识；
 * 这不是 2023 年的突然转向，而是 2014 年起十二年弧线的汇流。
 *
 * · 以作品 ID 为键的策展记录只写在本文件（CURATORIAL_NOTES / LINEAGE_STORIES）。
 *   v3 应用的 src/ 只调用下方通用函数，不写任何作品 ID 字符串字面量
 *   （tools/qa-harness/audit-app.mjs 的 id-literals 门禁）。
 * · classifyWorkStrand / getWorkChapter 只由作品字段推导（t / i / t2 / kind / med），不含作品 ID；
 *   对现有 31 件作品，它们的结果与 CURATORIAL_NOTES 中的人工判定逐一一致。
 * · 新作品若还没有策展札记，getWorkNarrative 生成如实标注的占位札记，不编造内容。
 */
import {
  LINEAGE,
  TOOLS,
  computeWorkCuratorialWeight,
  type PortfolioGraph,
  type WorkItem,
} from './portfolio';

export type StrandId = 'ai-agent' | 'spatial-3d' | 'game-motion' | 'field-cross';
export type ChapterId = 'ch-seed' | 'ch-space' | 'ch-craft' | 'ch-agent';

export interface CreatorThesis {
  headline: string;
  subheadline: string;
  manifestoBullets: string[];
  currentFocus: string;
}

export interface DomainStrand {
  id: StrandId;
  name: string;
  enName: string;
  color: string;
  /** 这条线为什么存在于他的创作基因里 */
  thesis: string;
  pivotYears: string;
  /** 这条线如何流入今天的 AI Agent 工作 */
  destinationAnchor: string;
}

export interface EvolutionChapter {
  id: ChapterId;
  order: number;
  years: string;
  /** 章节起点（含），单位与 WorkItem.t 相同（小数年）。getWorkChapter 只读这个阈值。 */
  tStart: number;
  /** 章节终点（不含）；最后一章为 Infinity（开放式，2026+）。 */
  tEnd: number;
  title: string;
  enTitle: string;
  turningPoint: string;
  /** 逐字摘自 portfolio-raw.json 的 SELF 或 WORKS */
  keyQuote: string;
  /** keyQuote 的出处（作品或自述来源 · 年份） */
  keyQuoteSource: string;
  architecturalMetaphor: string;
}

export interface CuratorialNote {
  workId: string;
  primaryStrand: StrandId;
  secondaryStrands: StrandId[];
  chapterId: ChapterId;
  curatorialMonologue: string;
  causalArrow: string;
  /** 逐字摘自该作品自身记录（title / ins / sta / see / meta） */
  seedQuote?: string;
}

export interface LineageStory {
  fromId: string;
  toId: string;
  threadLabel: string;
  causalStory: string;
  /** 与 LINEAGE 中同一条边的 inferred 一致（由数据推导，不手写） */
  inferred: boolean;
}

export interface WorkNarrative {
  note: CuratorialNote;
  strand: DomainStrand;
  chapter: EvolutionChapter;
  weightScore?: number;
}

/* ───────────────────────── 1. 创作者命题 ───────────────────────── */

export const CREATOR_THESIS: CreatorThesis = {
  headline: 'AI Agent × 创意 / 3D / 游戏 / 跨学科开发者',
  subheadline:
    '2015–2016 年埋下的计算种子——类游戏登录界面、Python + TTS + 神经网络生成的佛经声音、Chainer 与 CUDA 的排错指南、CADL 与 ml4a 的自学——在 2026 年长成 dsh-gen3d：一句需求，生成游戏可用的 3D 角色资产。这不是 2023 年的突然转向，而是十二年的汇流。',
  manifestoBullets: [
    '种子 · 2015–2016｜2014 年的佛教艺术考察给了母题，绘画的形式限制把他推向新媒体与计算：《起即观音》以类游戏登录界面开场，《迹忆》在黑客松上做成 Android 应用，《Landscape v1》用 Python、TTS 与神经网络让佛经数据发声，博客与 GitHub 留下 Chainer + CUDA、神经风格迁移、CADL、ml4a 的自学记录。',
    '空间 · 2016–2017｜从屏幕走进身体与空间：赢赞实习中 Kinect / Leap Motion / OpenCV 互动装置的现场搭建，BlackESC 在 LOOPY 视听现场之夜的 AV Live，以及用 Kinect、TouchDesigner 算法水墨与 OpenCV 声场完成的《Landscape v2》——林风眠创作银奖，中国美术学院收藏。',
    '工艺 · 2018–2022｜进入工业现场：LOL 系列 H5 的 Spine 角色动画与滑屏互动（S8 H5 传播量达千万级别）、三星期 35 个《我叫 MT4》角色动画（传播量超百万）、自学 Live2D、公司首套 Amazon 360° VR 广告与生产流程（销售额同比增长 15%）、ITCS 角色装配与角色动画认证、Pink Bear 三维角色模型规范（品牌 618 破亿）。',
    '汇流 · 2023–2026+｜Midjourney 连续性出图（2023）→ 腾讯 IEG 实习期间很多 AI 相关的作品（2024–2025）→ DeepSeek Harness 插件 dsh-gen3d（2026，npm 0.1.0 → 0.3.0）：直连 Meshy / 腾讯混元 3D / Tripo3D / Rodin，把一句需求或一张参考图变成带贴图、游戏可用的 3D 角色资产，并仍在持续演化。',
  ],
  currentFocus:
    '今天的卢周亨把重心放在 AI Agent 的实际应用上：让 Agent 进入他熟悉的创意、三维、游戏与开发工作流——从一句需求或一张参考图，到带贴图、游戏可用的 3D 角色资产。他持续探索新方向、吸收跨学科知识：B 站签名写着「三维动态设计师（C4D 转 Blender 进行中）」，GitHub 上 2024 年起收藏大模型工具，2026 年 11 月还转发了 AI 原生游戏引擎 ForgeAX 中用大模型建模的演示。dsh-gen3d 不是终点，而是这座馆里仍在施工的最高一层。',
};

/* ───────────────────────── 2. 四条领域线 ───────────────────────── */

export const DOMAIN_STRANDS: Record<StrandId, DomainStrand> = {
  'ai-agent': {
    id: 'ai-agent',
    name: 'AI · 代码 · Agent',
    enName: 'AI · Code · Agent',
    color: '#00E59B',
    thesis:
      '计算对他从来不只是工具。2015 年黑客松上的 Android 应用、2016 年用 Python + TTS + 神经网络迭代上百次的佛经声音、同年 Chainer + CUDA 的排错指南与 CADL / ml4a 自学——《Landscape v1》里他写下「在探索编程和计算的过程中，我接近了心中的宗教体验」。这是全馆最早埋下、也最终收拢其余三条线的一条线。',
    pivotYears: '2015–2016 种子 · 2023 Midjourney · 2024–2025 IEG · 2026 dsh-gen3d',
    destinationAnchor:
      '它就是汇流核心本身：dsh-gen3d 以 TypeScript 写成 DeepSeek Harness 插件，调度 Meshy、腾讯混元 3D、Tripo3D、Rodin 四家官方 API，2026 年 8 月 14 日至 25 日从 0.1.0 迭代到 0.3.0——十年前的代码与神经网络自学，在 Agent 时代变成可发布、可迭代的工具。',
  },
  'spatial-3d': {
    id: 'spatial-3d',
    name: '空间 · 三维 · 实时交互',
    enName: 'Space · 3D · Realtime',
    color: '#2563EB',
    thesis:
      '2015 年他「开始接触三维渲染」，把八臂十一面观音放上屏幕，又用 AR 放进杭州的著名景点；2017 年《Landscape v2》让观众的手臂与位置驱动算法水墨与声场；2018–2022 年沉入 C4D 工业三维：烟雾火特效、首套 Amazon 360° VR 广告与生产流程、角色装配认证、Pink Bear 三维角色模型规范。空间是他理解「作品如何被进入」的方式。',
    pivotYears: '2015 三维渲染与 AR · 2017 林风眠创作银奖 · 2018–2022 C4D 工业三维',
    destinationAnchor:
      '为 Agent 提供三维资产与空间的判断：dsh-gen3d 的产出是带贴图的 3D 资产，什么样的模型「可用」，正是这条线十余年三维实践要回答的问题；本馆的建筑本身，也是这条线的延伸。',
  },
  'game-motion': {
    id: 'game-motion',
    name: '游戏 · 角色 · 动态',
    enName: 'Game · Character · Motion',
    color: '#D9534F',
    thesis:
      '游戏感最早出现在 2015 年《起即观音》开场的「类游戏操作与起始登陆介面」；2018 年起它变成工业日常：偶像练习生 IP 角色动画、LOL 系列 H5、三星期 35 个《我叫 MT4》角色 Spine 动画、QQJoy 看板娘、自学 Live2D 的 K/DA 同人动画，再到 2022 年的角色创作参考画板。让角色动起来、被很多人看见，是这条线的训练。',
    pivotYears: '2015 类游戏界面 · 2018–2019 Spine / Live2D · 2022 角色创作画板',
    destinationAnchor:
      'dsh-gen3d 生成的不是任意模型，而是「游戏可用的 3D 角色资产」——角色与游戏，是这条线带进 Agent 时代的验收标准。',
  },
  'field-cross': {
    id: 'field-cross',
    name: '田野 · 跨界',
    enName: 'Fieldwork · Crossover',
    color: '#B88A44',
    thesis:
      '一切从 2014 年近两个月、几千公里的佛教艺术考察开始——「因为这次深刻的旅程，佛教艺术的美学开始进入我的生活」。之后是在佛画里放进 WiFi 的《龛》、受贝克特《呼吸》启发的废弃工厂摄影《歧途》、实验戏剧《演白》，再到 2021 年入驻 NFT 平台、2023 年的手绘临摹与短视频。这条线负责不断把新的学科与媒介带进来。',
    pivotYears: '2014 佛教艺术考察 · 2015 摄影与戏剧 · 2021 NFT · 2023 手绘与短视频',
    destinationAnchor:
      'Agent 时代最稀缺的是提问：从「我不能改变图片的结构，但我可以在内容上提出一些新的想法」（龛）到「我想知道我是否可以用这些新媒体来创作佛教艺术品？」（起即观音），这条线把每个新领域的问题带进工作流，也是他今天持续探索新方向、吸收跨学科知识的来源。',
  },
};

/* ───────────────────────── 3. 四个演进章节 ───────────────────────── */

/** 2016 年 11 月：赢赞实习（Kinect / Leap Motion / OpenCV 现场搭建）开启「空间」章。 */
const SPACE_CHAPTER_START = 2016 + 10 / 12;

export const EVOLUTION_CHAPTERS: EvolutionChapter[] = [
  {
    id: 'ch-seed',
    order: 1,
    years: '2014–2016',
    tStart: 2014,
    tEnd: SPACE_CHAPTER_START,
    title: '种子 · 从龛到代码',
    enTitle: 'Seed — From Shrine Niche to Code',
    turningPoint:
      '2014 年的佛教艺术考察给了他母题；2015 年他意识到绘画的形式限制让年轻一代对佛教艺术并不怎么感兴趣，于是转向新媒体——类游戏登录界面、三维渲染、AR；2016 年他用 Python、TTS 与神经网络让佛经数据发声，计算第一次与信仰体验接上了线。',
    keyQuote: '在探索编程和计算的过程中，我接近了心中的宗教体验。',
    keyQuoteSource: '《Landscape_No.4qso43l v1》· 2016',
    architecturalMetaphor:
      '凿空的龛：厚重的陶瓷与混凝土基准墙上凿出深浅不一的壁龛，作品像供奉物一样嵌进墙体的负空间；最深的一龛向上打穿，漏下第一束薄荷绿的计算之光。',
  },
  {
    id: 'ch-space',
    order: 2,
    years: '2016–2017',
    tStart: SPACE_CHAPTER_START,
    tEnd: 2018,
    title: '空间 · 身体进入作品',
    enTitle: 'Space — The Body Enters the Work',
    turningPoint:
      '他发现严肃的作品因为缺乏互动而显得单调，想让观众「通过位置的移动和姿势的变化来创造属于他们的声音和视觉」。在赢赞实习中经手 Kinect / Leap Motion / OpenCV 的现场搭建之后，《Landscape v2》用 Kinect、TouchDesigner 算法水墨与 OpenCV 声场获林风眠创作银奖；同年夏天，BlackESC 登上 LOOPY 视听现场之夜。',
    keyQuote: '我相信互动是未来艺术创作的根本，因为它与人……联系在一起。',
    keyQuoteSource: '《Landscape_No.4qso43l v2》· 2017',
    architecturalMetaphor:
      '穿孔的桥：一道斜向悬挑的多层空间桥把种子层托向工艺层，桥体被观众的路径打穿，开口里嵌入无框光板；人走过时，结构本身就是交互界面。',
  },
  {
    id: 'ch-craft',
    order: 3,
    years: '2018–2022',
    tStart: 2018,
    tEnd: 2023,
    title: '工艺 · 角色动态与工业三维',
    enTitle: 'Craft — Character Motion & Industrial 3D',
    turningPoint:
      '2018 年起，他把新媒体的手艺带进商业生产：Spine 角色动画与互动 H5、自学 Live2D、腾讯太空麻将的烟雾火特效、首套 Amazon 360° VR 广告与生产流程，再到 C4D 角色装配认证与 Pink Bear 三维角色模型规范——在时限、规模与规范里交付，同时仍以「新媒体艺术从业者」自述。',
    keyQuote: '有两年工作经验的动态设计师（motion designer）与新媒体艺术从业者',
    keyQuoteSource: 'zhouheng.art 英文版自述 · 2021（大意）',
    architecturalMetaphor:
      '悬挑的工坊翼：一组倾斜整体板与悬臂甲板沿时间轴依次出挑，像生产线上的工位；斜向桁架把角色动态（朱红）与三维管线（钴蓝）绞合在一起，承托上方的汇流层。',
  },
  {
    id: 'ch-agent',
    order: 4,
    years: '2023–2026+',
    tStart: 2023,
    tEnd: Number.POSITIVE_INFINITY,
    title: '汇流 · AI Agent 核心',
    enTitle: 'Convergence — The AI Agent Nexus',
    turningPoint:
      '2023 年春夏，他连续三个月用三种媒介练手：Midjourney 连续性出图、短视频、不透明水彩临摹；2024–2025 年在腾讯 IEG 实习期间做了很多 AI 相关的作品；2026 年发布 dsh-gen3d——AI、代码、三维、角色与游戏第一次出现在同一件作品里，并被同一个 Agent 工作流调度。',
    keyQuote: '把一句需求 / 一张参考图变成带贴图、游戏可用的 3D 角色资产。',
    keyQuoteSource: 'dsh-gen3d · 2026',
    architecturalMetaphor:
      '悬浮的汇流核心：四股带色的结构肋梁从下方三个时代斜向升起，在最高处锁进一圈悬吊的环形平台——Cyber-Lotus 居于环心成为 AI Agent 汇流核心，dsh-gen3d 与 IEG 是环上的锚点；顶部不封闭，留给仍在施工的下一层。',
  },
];

const CHAPTER_BY_ID = Object.fromEntries(
  EVOLUTION_CHAPTERS.map((chapter) => [chapter.id, chapter])
) as Record<ChapterId, EvolutionChapter>;

/* ───────────────────────── 4. 31 件作品的策展札记 ───────────────────────── */

const NOTE_LIST: CuratorialNote[] = [
  {
    workId: 'trip',
    primaryStrand: 'field-cross',
    secondaryStrands: [],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '全馆的地基：2014 年 9 月到 10 月中旬，近两个月、几千公里、几乎穿越整个中国大陆的佛教艺术考察。它本身不是一件作品，却成了他本科期间创作的灵感来源——《龛》的佛画、《起即观音》与《Avalokiteśvara@qq.com》的观音、《Landscape》的佛经数据，母题都能追溯到这一路拍下的雕像与绘画。',
    causalArrow: '行走 → 母题',
    seedQuote: '因为这次深刻的旅程，佛教艺术的美学开始进入我的生活。',
  },
  {
    workId: 'kan',
    primaryStrand: 'field-cross',
    secondaryStrands: [],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '考察后的第一份答卷，也是他方法论的原型：传统佛画的结构不能改，就在内容上提出新想法——释迦牟尼与两位弟子身边出现了 WiFi、乐器与电子产品，地狱里最常见的怪物也成了他的新主题。作品展于中国美术学院绘画展「仿佛之间」；一年后，这种「固定结构 + 当代内容」的嫁接从画面搬进了新媒体。',
    causalArrow: '固定佛画结构 → 当代内容嫁接',
    seedQuote: '我不能改变图片的结构，但我可以在内容上提出一些新的想法。',
  },
  {
    workId: 'qitu',
    primaryStrand: 'field-cross',
    secondaryStrands: [],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '本馆第一件不以佛教为题的作品：受贝克特剧本《呼吸》启发，他在废弃的杭州氧气制造厂拍下二十七幅照片，用历史遗留的标语、口号与人的印记对照冰冷的建筑。作品展于丽水国际摄影节并被中国美术学院收藏；「人的痕迹 × 冰冷体量」这组对照，也是本馆用混凝土与陶瓷负空间承载记忆的出发点。',
    causalArrow: '佛教母题 → 人的痕迹与建筑',
    seedQuote: '看看自然如何把人为环境侵蚀，融合，交互。正如呼吸。',
  },
  {
    workId: 'yanbai',
    primaryStrand: 'field-cross',
    secondaryStrands: ['spatial-3d'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '资料只留下时间、类型与场地：2015 年 7 月，中国美术学院实验剧场的一出实验戏剧。但它是「现场」这条线在本馆的第一个节点——四个月后，《起即观音》把现场推进到实时渲染与四声道音景；再一个月，《Avalokiteśvara@qq.com》面对近 3000 名观众。',
    causalArrow: '剧场 → 实时视听现场',
  },
  {
    workId: 'qiji',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['field-cross', 'game-motion', 'ai-agent'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '他意识到绘画的形式限制让年轻一代对佛教艺术并不怎么感兴趣，于是转向新媒体。作品以一个出人意料的入口开场——类游戏的操作与登录界面，随后是点线交织的运动画面与低频唱经声，用 Quartz Composer、Max/MSP、Ableton Live 在双屏、四声道的现场实时渲染与调控。游戏、代码、现场与信仰第一次同框，本馆的「游戏」线由此起头。',
    causalArrow: '佛画 → 类游戏界面的实时视听',
    seedQuote: '我想知道我是否可以用这些新媒体来创作佛教艺术品？',
  },
  {
    workId: 'aval',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['field-cross', 'game-motion'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '《起即观音》演出后的热烈反馈推着他继续：他开始接触三维渲染，为作品加入一个立体人物作为主角——来自网络空间想象建造的八臂十一面观音。2015 年圣诞夜的杭州迷因城市，偶像出现在屏幕上时近 3000 名观众大声惊呼；这是本馆第一个三维「角色」，十一年后的 dsh-gen3d 生成的仍是 3D 角色。',
    causalArrow: '实时视听 → 三维偶像',
    seedQuote: '我更加坚定了，相信佛教艺术的新形式可能是正确的道路。',
  },
  {
    workId: 'jiyi',
    primaryStrand: 'ai-agent',
    secondaryStrands: [],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '同一个 12 月的另一面：他所在的 Alt_Man 团队在首届中国文艺黑客松（杭州）用两天做出 Android 手机应用《迹忆》，原站记载获二等奖。资料不多，但它是本馆第一件以软件形态交付的作品——2026 年的 dsh-gen3d 则以 npm 包发布。',
    causalArrow: '黑客松 → 可交付的软件',
  },
  {
    workId: 'cyber',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['field-cross', 'game-motion'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '八臂十一面观音离开了舞台屏幕：他负责概念与三维，在虚拟空间中模拟雕像的手势与动作，再由黄颖雯以 Unity AR 把想象中的众神叠加到杭州的著名景点。从「在台上被看见」到「在城市里被遇见」，三维造像第一次进入真实空间。',
    causalArrow: '舞台偶像 → 城市 AR',
    seedQuote: '利用 AR 技术将想象中的众神与杭州的著名景点相结合。',
  },
  {
    workId: 'blog2016',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['spatial-3d', 'field-cross'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '2016 年的博客写着他的自我定位。3 月的《Digital Native 与 Virtual Avatar》讨论线上意识与线下自我，计划用 Neural Transfer 风格迁移或 Processing / openFrameworks 程序生成肖像并开源；4 月他写下 Chainer 配置 CUDA 的排错指南，9 月做了杭州文博会 VR 项目方案。「用程序生成一个虚拟形象」的念头在这里成形，十年后在 dsh-gen3d 的 3D 角色生成里有了工程化的回声。',
    causalArrow: '虚拟形象构想 → 深度学习环境',
    seedQuote: 'Student of Open Media Lab | Media Art | Sound Art | Coder',
  },
  {
    workId: 'land1',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['field-cross', 'spatial-3d'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '本馆的心脏：2016 年他看到人工智能已开始用于艺术风格转移，于是追问——能学习和重新创造图像的 AI，能否以同样的方式创造音乐。他与麻文博用 Python 从网络佛经数据库收集、清洗、生成文本，经 TTS 转为语音，再用神经网络迭代上百次，在 MEME SONIC 1.1 现场演出。贯穿全馆的那句话就写在这里——计算第一次与信仰体验接上了线。',
    causalArrow: '佛经数据 → 神经网络生成的声音',
    seedQuote: '在探索编程和计算的过程中，我接近了心中的宗教体验。',
  },
  {
    workId: 'gh2016',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['spatial-3d'],
    chapterId: 'ch-seed',
    curatorialMonologue:
      '与《Landscape v1》同一年，学习变成了系统：他在 GitHub 集中收藏神经风格迁移、Deep Dream、深度可视化、CADL、ml4a，以及 openFrameworks、Cinder、墨水模拟 ofxInkSim 与 Kinect 交互系统 crea，并自建 VirtualAvatarGenerator、Processing 每日练习与 Python 网络数据采集仓库。这份清单几乎预告了后来的走向：算法水墨与 Kinect 在 2017 年的《Landscape v2》里出现，机器学习与虚拟形象则在 2023 年后重新浮出。',
    causalArrow: '单件实验 → 自学体系',
  },
  {
    workId: 'intern',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['ai-agent'],
    chapterId: 'ch-space',
    curatorialMonologue:
      '第一次以职业身份进入互动装置现场：在上海赢赞，他协助技术主管完成实验项目的需求分析与开发设计，并在 4 天内完成 Adidas 互动项目广州与上海两地场馆的现场搭建与对接，工具是 Kinect、Leap Motion 与 OpenCV。几个月后的《Landscape v2》同样以 Kinect 与 OpenCV 为骨架——工具链上的重合清晰可见。',
    causalArrow: '艺术现场 → 商业互动装置',
    seedQuote: '4 天内完成 Adidas 互动项目广州场馆与上海场馆的现场搭建与对接。',
  },
  {
    workId: 'loopy2017',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['ai-agent'],
    chapterId: 'ch-space',
    curatorialMonologue:
      'BlackESC 是他与麻文博在 2015–2017 年组建的视听 / 互动组合，演出预告列出过 2015 年迷因城市与 2016 年 MEME SONIC 1.1。2017 年 6 月 29 日，他们以 AV Live 组合登上杭州 LOOPY 视听现场之夜「Axxxx Vxxxxx Live: 畫質.AVi」。这是本馆「现场」线的最后一个节点：此后，实时与交互转入商业 H5 与工业三维。',
    causalArrow: '双人组合 → 视听现场之夜',
  },
  {
    workId: 'land2',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['field-cross', 'ai-agent'],
    chapterId: 'ch-space',
    curatorialMonologue:
      '他发现严肃的作品因为缺乏互动而显得单调，于是让观众的位置与姿势来创造属于自己的声音和视觉：Kinect 读取手臂，TouchDesigner 编写的算法水墨随之流动，OpenCV 捕捉位置生成声场。2017 年在中国美术学院「拓路踏歌行」展出，获林风眠创作银奖并被学院收藏——佛教母题、代码与观众的身体在同一个空间里互相回应，这是本馆「空间」线的顶点。',
    causalArrow: '声音作品 → 身体驱动的空间装置',
    seedQuote: '我想知道观众是否可以通过位置的移动和姿势的变化来创造属于他们的声音和视觉。',
  },
  {
    workId: 'idol',
    primaryStrand: 'game-motion',
    secondaryStrands: ['spatial-3d'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '本馆在一只的第一份记录（2018 年 5 月）：消消乐 × 偶像练习生 IP 角色动画的 H5 动画渲染与合成（3D & AE）。角色、三维与游戏三个标签在本馆第一次同时出现在一件商业交付上——八年后，它们与 AI、代码一起出现在 dsh-gen3d 上。',
    causalArrow: '艺术现场 → 商业 IP 角色动画',
    seedQuote: '完成消消乐 × 偶像练习生的 IP 角色动画的 H5 动画渲染及合成（3D & AE）。',
  },
  {
    workId: 'mahj',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '为腾讯太空麻将宣传 H5 视频制作烟雾火特效模拟与材质渲染，获腾讯年度创意视频提名。三维在这里从「造一个形象」扩展到「模拟一种物理现象」：特效、材质与渲染这些工业三维的基本功，开始进入他的工具箱。',
    causalArrow: '三维造像 → 特效与材质模拟',
    seedQuote: '制作腾讯太空麻将宣传 H5 宣传视频的烟雾火特效模拟及材质渲染。',
  },
  {
    workId: 'lol',
    primaryStrand: 'game-motion',
    secondaryStrands: ['spatial-3d'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '2018 年 6 月到次年 1 月，他为 LOL 系列 H5 做人物 Spine 交互动画：冰雪节与新春皮肤 H5 的全流程 Spine 角色动画、S8 H5 宣传片剪辑（该 H5 传播量达千万级别），新春皮肤 H5 还配合程序实现滑屏互动，成为公司首个全机型适配的滑屏互动 H5。《Landscape v2》里「互动是未来艺术创作的根本」的信念，在这里落到了手机屏幕上。',
    causalArrow: '空间互动 → 手机端角色交互',
    seedQuote: '新春皮肤 H5 全流程 Spine 动画并配合程序实现滑屏互动，为公司首个全机型适配滑屏互动 H5。',
  },
  {
    workId: 'mt4',
    primaryStrand: 'game-motion',
    secondaryStrands: [],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '三星期、35 个角色：他为《我叫 MT4》开荒互动 H5 完成原画角色的 Spine 动画，传播量超百万，获站酷首页推荐；同一组动画以「Mobile Game Addiction」为题发布在 Behance 与 Dribbble，Behance 上记录到 1,032 次浏览。时限与规模，是工业角色动画给他的基本尺度。',
    causalArrow: '单个角色 → 35 个角色的量产',
    seedQuote: '在三星期内制作完成《我叫 MT4》开荒互动 H5 的原画角色 Spine 动画制作（35 个角色动画），传播量超百万。',
  },
  {
    workId: 'qqjoy',
    primaryStrand: 'game-motion',
    secondaryStrands: [],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '为 QQJoy 2018 动漫展制作动态宣传短视频的全流程角色 Spine 动画与 AE 动画；Vimeo 上还留着 25 秒的看板娘动画与角色分层动态预演。从分层预演到全流程交付，2D 角色动画的完整管线在这一年被他走通。',
    causalArrow: '分层预演 → 全流程角色动画',
    seedQuote: '制作 QQJoy 2018 动漫展动态宣传短视频的全流程角色 Spine 动画及 AE 动画。',
  },
  {
    workId: 'kda',
    primaryStrand: 'game-motion',
    secondaryStrands: [],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '工作之外的自我加训：2018 年 12 月，他自学 Live2D，为 K/DA 阿卡丽做了一段同人动画，并公开了 60 秒的制作过程。可以从这里看到一个持续至今的节奏——新工具出现，就用一件自己的作品把它学会；后来的 C4D 转 Blender、Midjourney 与 dsh-gen3d 都是同一种节奏。',
    causalArrow: '商业 Spine → 自学 Live2D',
    seedQuote: '学习并使用 Live2D 制作了 K/DA 的原画饭制动画。',
  },
  {
    workId: 'xsense',
    primaryStrand: 'spatial-3d',
    secondaryStrands: [],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '在深圳桥溪控股，他为 X-Sense、X-Waves、Novete 完成公司第一套 Amazon 360° VR 在线广告，并开发了生产流程，使产品销售额同比增长 15%。这是本馆第一次出现「生产流程」：交付的不只是一条广告，而是一套能反复生产的方法——这种能力，在 Agent 时代有了新的载体。',
    causalArrow: '单件三维 → 三维生产流程',
    seedQuote: '完成公司的第一套 Amazon 360 度 VR 在线广告，开发生产流程，使产品销售额相较去年增长了 15%。',
  },
  {
    workId: 'c4d',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '2020 年底在上海映速 IHDT 第 38 期完成 C4D 毕业动画，作品获 IHDT 官方 B 站与微信视频号推送；同年 11 月，他在 B 站发布《心灵奇旅》主角 Joe 的 C4D R23 角色绑定展示，2022 年初又通过 ITCS C4D 行业技术认证，获角色装配与角色动画系列专项认证。三维从「会做」走向「有标准」：角色能被装配、被驱动，才能被生产。',
    causalArrow: '三维动画 → 角色装配标准',
    seedQuote: '2022 年初参加 ITCS C4D 行业技术认证标准测试，并获得角色装配与角色动画系列专项认证。',
  },
  {
    workId: 'pink',
    primaryStrand: 'spatial-3d',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '在完美日记集团，他与视觉部共创新品牌 Pink Bear 的 IP 形象与三维角色模型规范，并持续输出动画 TVC 与平面渲染图；品牌创始 3 个月全渠道累计 3000 万销售额，618 时破亿。比销量更值得记住的是那份「三维角色模型规范」——它与五年后 dsh-gen3d 追求的「游戏可用的 3D 角色资产」遥相呼应。',
    causalArrow: '角色绑定 → 品牌级三维角色规范',
    seedQuote: '在品牌创始 3 个月时全渠道实现累计 3000 万销售额，在 618 时实现破亿销售额。',
  },
  {
    workId: 'pdtvc',
    primaryStrand: 'spatial-3d',
    secondaryStrands: [],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '同一集团的另一条产线：为完美日记小细跟七夕礼盒、王者联名款眼影制作三维动画 TVC 与电商视觉，并为集团收购的法国高端护肤品牌 Galenic 制作微信视频号三维 ASMR 视频。三维从角色延伸到产品与质感，覆盖品牌、电商与短视频三种出口。',
    causalArrow: '品牌角色 → 产品三维 TVC',
    seedQuote: '为集团收购的法国高端护肤品牌 Galenic 制作微信视频号三维 ASMR 视频。',
  },
  {
    workId: 'nft2021',
    primaryStrand: 'field-cross',
    secondaryStrands: ['spatial-3d'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '2021 年 10 月，他在 X 上申请加入 NFT 平台 Foundation 成为创作者并宣布入驻，也在 Rarible 验证了推特账号。资料只记录到这一步：Foundation 已下线，Rarible 上没有找到主页，是否铸造过作品待补。它留下的是一个跨界姿态——在完美日记集团做工业三维的同一年，他仍在试探作品的新流通方式。',
    causalArrow: '商业三维 → NFT 平台的试探',
  },
  {
    workId: 'pin2022',
    primaryStrand: 'game-motion',
    secondaryStrands: ['field-cross'],
    chapterId: 'ch-craft',
    curatorialMonologue:
      '2022 年他在 Pinterest 建立了一组参考画板：考研角色创作、分镜气氛图、角色马克笔色彩。经过 2018 年起的商业角色动画与三维工作，他把造型、色彩与分镜重新当作要学习的学科；它与 2023 年《用 Midjourney 帮助动画考研备考》同属一段以「考研」为名的学习期。',
    causalArrow: '工业角色动画 → 角色创作的再学习',
    seedQuote: '2022 年建立的一组参考画板：考研角色创作、分镜气氛图、角色马克笔色彩。',
  },
  {
    workId: 'mj2023',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-agent',
    curatorialMonologue:
      '七年后，2016 年在 GitHub 收藏的神经风格迁移、Deep Dream 这类图像生成技术，已经以 Midjourney 这样的服务来到手边：2023 年 4 月，他在 B 站发布《如何利用Midjourney帮助动画考研备考，连续性出图技巧》。重点在「连续性出图」——让生成服务于动画的连续画面；这是 AI 自 2016 年后重新回到他的作品，而且是以可以教给别人的工作流形态。',
    causalArrow: '自学神经网络 → AI 出图工作流',
    seedQuote: '如何利用Midjourney帮助动画考研备考，连续性出图技巧',
  },
  {
    workId: 'yuzhou2023',
    primaryStrand: 'field-cross',
    secondaryStrands: [],
    chapterId: 'ch-agent',
    curatorialMonologue:
      '一支 47 秒的 B 站短视频：如果用《宇宙探索编辑部》打开我的生活。资料只记录了标题与时长；但放在时间线上看，2023 年 4、5、6 月他连续用三种媒介练手——AI 出图、短视频、不透明水彩——跨学科吸收在这一年是日常，而不是口号。',
    causalArrow: 'AI 教程 → 个人叙事短片',
  },
  {
    workId: 'spider2023',
    primaryStrand: 'field-cross',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-agent',
    curatorialMonologue:
      'AI 出图两个月后，他回到手上：用 nicker 不透明水彩、霹雳马彩铅与法卡勒马克笔临摹《蜘蛛侠：纵横宇宙》设定图。生成与手绘在同一个春夏并行——他用手去理解造型与色彩是如何被设计出来的。',
    causalArrow: 'AI 出图 → 回到手绘',
    seedQuote: '临摹蜘蛛侠纵横宇宙设定图，画材是 nicker，霹雳马彩铅，法卡勒马克笔等。',
  },
  {
    workId: 'ieg',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['game-motion'],
    chapterId: 'ch-agent',
    curatorialMonologue:
      '2024–2025 年，他在腾讯 IEG（互动娱乐事业群）实习，期间做了很多 AI 相关的作品（本人确认）；原站 2024 年 5 月新增的 AIGC 栏目至今是占位页，2024、2025 两年的空位对应的正是这段经历。具体作品与可公开范围仍待补——本馆把它作为汇流核心的一座锚点如实留白，它连接起个人的 AI 工作流与 2026 年的 dsh-gen3d。',
    causalArrow: '个人 AI 工作流 → 团队 AI 创作',
    seedQuote: '在 IEG 实习期间做了很多 AI 相关的作品。',
  },
  {
    workId: 'dsh',
    primaryStrand: 'ai-agent',
    secondaryStrands: ['spatial-3d', 'game-motion'],
    chapterId: 'ch-agent',
    curatorialMonologue:
      '十二年弧线的汇流点：DeepSeek Harness 的 3D 角色生成插件，以 TypeScript 写成，直连 Meshy、腾讯混元 3D、Tripo3D、Rodin（Hyper3D）四家官方 API，把一句需求或一张参考图变成带贴图、游戏可用的 3D 角色资产；2026 年 8 月 14 日至 25 日，npm 版本从 0.1.0 迭代到 0.3.0。2016 年的代码与神经网络、2015 年起的三维造像、2018 年起的角色与游戏、2021 年的三维角色规范，在这里第一次被同一个 Agent 工作流调度。',
    causalArrow: '四条线 → 一句需求生成 3D 角色',
    seedQuote: '把一句需求 / 一张参考图变成带贴图、游戏可用的 3D 角色资产。',
  },
];

export const CURATORIAL_NOTES: Record<string, CuratorialNote> = Object.fromEntries(
  NOTE_LIST.map((note) => [note.workId, note])
);

/* ───────────────────────── 5. 十条谱系的因果故事 ───────────────────────── */

const LINEAGE_STORY_DRAFTS: Omit<LineageStory, 'inferred'>[] = [
  {
    fromId: 'trip',
    toId: 'kan',
    threadLabel: '行走 → 龛像',
    causalStory:
      '考察途中他「拍了很多照片，大部分是关于佛教相关的雕像、绘画等艺术类型」；考察在 2014 年 10 月中旬结束，11 月便有了《龛》。他保留传统佛画的固定结构——释迦牟尼与两位弟子——只在内容上动手，放进 WiFi、乐器与电子产品，并开始画地狱里的怪物：「结构不变、内容更新」的方法第一次成形。',
  },
  {
    fromId: 'kan',
    toId: 'qiji',
    threadLabel: '画面 → 新媒体界面',
    causalStory:
      '绘画的形式限制让他意识到「年轻一代对这种佛教艺术风格并不怎么感兴趣」，于是追问能否用新媒体创作佛教艺术。一年后的《起即观音》给出答案：在《龛》里被画进佛像身边的电子产品，可以说变成了作品的入口本身——类游戏的操作与登录界面，随后是点线交织的实时画面与低频唱经声，以 Quartz Composer、Max/MSP、Ableton Live 在双屏、四声道的现场实时渲染与调控。',
  },
  {
    fromId: 'qiji',
    toId: 'aval',
    threadLabel: '现场反馈 → 三维偶像',
    causalStory:
      '「在作品《起即观音》演出结束后，现场观众的反馈非常热烈，这也激发了我对这种艺术表达的更深入的探索。同时，我开始接触三维渲染。」一个月后，他与声音艺术家王长存在杭州迷因城市圣诞夜演出《Avalokiteśvara@qq.com》，新增的立体主角是来自网络空间想象建造的八臂十一面观音；偶像出现时近 3000 名观众大声惊呼，让他更加坚定「佛教艺术的新形式可能是正确的道路」。',
  },
  {
    fromId: 'aval',
    toId: 'cyber',
    threadLabel: '舞台偶像 → 城市 AR',
    causalStory:
      '两件作品的 Vimeo 记录都标注为 20151224 @ Meme City，主角都是八臂十一面观音。《Cyber Buddha》里，他负责概念与三维，在虚拟空间中模拟雕像的手势与动作，由黄颖雯以 Unity AR 把想象中的众神叠加到杭州的著名景点——可以读作同一尊三维观音从舞台屏幕走进了城市空间。',
  },
  {
    fromId: 'aval',
    toId: 'land1',
    threadLabel: '三维偶像 → 神经网络之声',
    causalStory:
      '同一个现场圈子把他带到下一站：王长存的履历同时列有 2015 年 12 月迷因城市与 2016 年 4 月 Meme Sonic 1.1。四个月后，在「迷迷之音」MEME SONIC 1.1，他的注意力从图像转向 AI——既然人工智能能学习和重新创造图像，能否以同样的方式创造音乐？他与麻文博用 Python 从网络佛经数据库收集、清洗、生成文本，经 TTS 转为语音，再用神经网络迭代上百次；同月，他在博客写下深度学习框架 Chainer 配置 CUDA 的排错指南。',
  },
  {
    fromId: 'land1',
    toId: 'land2',
    threadLabel: '声音 → 身体与声场',
    causalStory:
      '他发现严肃的作品因为缺乏互动而显得单调，于是想让观众通过位置与姿势创造属于自己的声音和视觉。v2 延续了 v1 的佛教母题与合作者麻文博（从 Python 转为 OpenCV 追踪），加入 Kinect 读取手臂、TouchDesigner 编写的算法水墨与 Ambisonics 空间声场；2017 年在中国美术学院「拓路踏歌行」展出，获林风眠创作银奖并被学院收藏。其间他在赢赞实习中经手的 Kinect 与 OpenCV，也出现在这件装置的工具链里。',
  },
  {
    fromId: 'land1',
    toId: 'gh2016',
    threadLabel: '一件作品 → 一套自学',
    causalStory:
      '《Landscape v1》提到的「艺术风格转移」，在同一年的 GitHub 收藏里成了系统：神经风格迁移、Deep Dream、深度可视化、CADL（深度学习的创意应用）、ml4a，以及 openFrameworks、Cinder、墨水模拟 ofxInkSim 与 Kinect 交互系统 crea。自建的 PythonScrapingLearning（Python 网络数据采集）呼应了 v1 用 Python 收集与清洗数据的流程，VirtualAvatarGenerator 则延续了博客里「生成虚拟形象」的计划。',
  },
  {
    fromId: 'gh2016',
    toId: 'mj2023',
    threadLabel: '自学的模型 → 手边的工具',
    causalStory:
      '2016 年在 GitHub 上收藏的神经风格迁移与 Deep Dream，还是要自己配置环境的代码（同年他写下 Chainer 配置 CUDA 的排错指南）；七年后，图像生成已是可以直接调用的服务。2023 年 4 月，他在 B 站发布《如何利用Midjourney帮助动画考研备考，连续性出图技巧》——AI 以工作流的形态回到他的创作，并且被他讲给别人听。',
  },
  {
    fromId: 'mj2023',
    toId: 'ieg',
    threadLabel: '个人工作流 → 团队 AI 创作',
    causalStory:
      '原站在 2024 年 5 月新增了 AIGC 栏目，至今是占位页；本人确认，2024、2025 两年的空位对应的正是在腾讯 IEG（互动娱乐事业群）的实习——期间做了很多 AI 相关的作品。具体作品、职责与可公开范围仍待补，本馆在此如实留白，不做推测。',
  },
  {
    fromId: 'ieg',
    toId: 'dsh',
    threadLabel: 'AI 创作 → Agent 插件',
    causalStory:
      'GitHub 记录显示他 2024 年起收藏大模型工具，2026 年 8 月发布 dsh-gen3d：DeepSeek Harness 插件，直连 Meshy、腾讯混元 3D、Tripo3D、Rodin（Hyper3D）四家官方 API，把一句需求或一张参考图变成带贴图、游戏可用的 3D 角色资产。几条老线在这里拧在一起——2016 年的 Python / openFrameworks 代码自学、2015 年起的三维造像、2018 年起的角色动画、2021 年的 Pink Bear 三维角色模型规范与 2022 年的角色装配认证——从「在团队里做 AI 作品」走到「自己发布 Agent 工具」。',
  },
];

export const LINEAGE_STORIES: LineageStory[] = LINEAGE_STORY_DRAFTS.map((story) => ({
  ...story,
  inferred:
    LINEAGE.find((edge) => edge.from === story.fromId && edge.to === story.toId)?.inferred ?? true,
}));

/* ───────────────────────── 6. 通用推导函数（零作品 ID） ───────────────────────── */

const STRAND_ORDER: readonly StrandId[] = ['ai-agent', 'spatial-3d', 'game-motion', 'field-cross'];

/** 兴趣标签 → [线索, 权重]。键是 INTERESTS 的 ID（与作品 ID 无重叠）。 */
const INTEREST_SIGNAL: Readonly<Record<string, readonly [StrandId, number]>> = {
  ai: ['ai-agent', 3],
  code: ['ai-agent', 1],
  three: ['spatial-3d', 1],
  interact: ['spatial-3d', 1],
  live: ['spatial-3d', 0.75],
  sound: ['spatial-3d', 0.75],
  xushi: ['spatial-3d', 0.75],
  char: ['game-motion', 1],
  game: ['game-motion', 1],
  walk: ['field-cross', 1],
  trace: ['field-cross', 1],
  monster: ['field-cross', 1],
  buddh: ['field-cross', 0.75],
  guji: ['field-cross', 0.75],
  ink: ['field-cross', 0.75],
};

/** work.med 是人工整理的一行媒介标签，信号最强；每条线索最多计一次。 */
const MEDIUM_WEIGHT = 2.5;
const MEDIUM_SIGNAL: readonly (readonly [StrandId, RegExp])[] = [
  ['ai-agent', /\bAI\b|AIGC|Agent|代码|编程|应用|插件|TypeScript/],
  ['game-motion', /动画|角色|游戏|Spine|Live2D/],
  ['spatial-3d', /三维|3D|\bAR\b|\bVR\b|装置|视听|交互|空间/],
  ['field-cross', /田野|考察|绘画|摄影|戏剧|手绘|视频|NFT/],
];

/** 工具按 TOOLS 里的标签匹配（不在代码里写工具 ID）；每个工具只计入第一个命中的线索。 */
const TOOL_WEIGHT = 0.75;
const TOOL_SIGNAL: readonly (readonly [StrandId, RegExp])[] = [
  ['ai-agent', /Python|神经网络|TTS|FFT|OpenFrameworks|TypeScript|Midjourney|Meshy|混元|Tripo|Rodin/i],
  [
    'spatial-3d',
    /Quartz Composer|Max\/MSP|Ableton|Unity|Kinect|Leap Motion|OpenCV|TouchDesigner|Ambisonics|Cinema 4D|Blender/i,
  ],
  ['game-motion', /After Effects|Spine|Live2D/i],
  ['field-cross', /中国画|曝光|水彩/],
];

const TOOL_LABEL: Readonly<Record<string, string>> = Object.fromEntries(
  TOOLS.map((tool) => [tool.id, tool.label])
);

/** 同分或零信号时，作品靠向所属章节的代表线索。 */
const CHAPTER_SIGNATURE: Readonly<Record<ChapterId, StrandId>> = {
  'ch-seed': 'field-cross',
  'ch-space': 'spatial-3d',
  'ch-craft': 'game-motion',
  'ch-agent': 'ai-agent',
};
const CHAPTER_BIAS = 0.25;
/** kind 为 'future' 的作品默认靠向他今天的重心（AI Agent）；明确信号会覆盖它。 */
const FUTURE_KIND_BIAS = 0.5;

function strandSignals(work: WorkItem): Record<StrandId, number> {
  const scores: Record<StrandId, number> = {
    'ai-agent': 0,
    'spatial-3d': 0,
    'game-motion': 0,
    'field-cross': 0,
  };
  for (const interest of work.i ?? []) {
    if (!Object.hasOwn(INTEREST_SIGNAL, interest)) continue;
    const [strand, weight] = INTEREST_SIGNAL[interest];
    scores[strand] += weight;
  }
  for (const toolId of work.t2 ?? []) {
    const label = Object.hasOwn(TOOL_LABEL, toolId) ? TOOL_LABEL[toolId] : toolId;
    const hit = TOOL_SIGNAL.find(([, pattern]) => pattern.test(label));
    if (hit) scores[hit[0]] += TOOL_WEIGHT;
  }
  const medium = work.med ?? '';
  for (const [strand, pattern] of MEDIUM_SIGNAL) {
    if (pattern.test(medium)) scores[strand] += MEDIUM_WEIGHT;
  }
  if (work.kind === 'future') scores['ai-agent'] += FUTURE_KIND_BIAS;
  return scores;
}

function pickStrand(scores: Record<StrandId, number>): StrandId {
  let best = STRAND_ORDER[0];
  for (const id of STRAND_ORDER) if (scores[id] > scores[best]) best = id;
  return best;
}

/** 由兴趣（i）、工具（t2）、媒介（med）、类型（kind）与年代（t）推导主线索；不读作品 ID。 */
export function classifyWorkStrand(work: WorkItem): StrandId {
  const scores = strandSignals(work);
  scores[CHAPTER_SIGNATURE[getWorkChapter(work)]] += CHAPTER_BIAS;
  return pickStrand(scores);
}

/** 只按 work.t 与章节阈值（tStart）归章；早于 2014 归入首章，2023 之后一律归入开放式的汇流章。 */
export function getWorkChapter(work: WorkItem): ChapterId {
  let chapter = EVOLUTION_CHAPTERS[0];
  for (const candidate of EVOLUTION_CHAPTERS) {
    if (work.t >= candidate.tStart) chapter = candidate;
  }
  return chapter.id;
}

/** 尚无策展札记的新作品：用通用推导生成如实标注的占位札记，引语只取作品自身记录。 */
function draftUncuratedNote(work: WorkItem): CuratorialNote {
  const signals = strandSignals(work);
  const primaryStrand = classifyWorkStrand(work);
  const chapterId = getWorkChapter(work);
  const strand = DOMAIN_STRANDS[primaryStrand];
  return {
    workId: work.id,
    primaryStrand,
    secondaryStrands: STRAND_ORDER.filter((id) => id !== primaryStrand && signals[id] >= 1)
      .sort((a, b) => signals[b] - signals[a])
      .slice(0, 2),
    chapterId,
    curatorialMonologue: `《${work.title}》（${work.date} · ${work.med}）尚未撰写策展札记。按媒介、兴趣与工具标签，它暂归「${strand.name}」线，位于「${CHAPTER_BY_ID[chapterId].title}」章节，待策展补写。`,
    causalArrow: `${work.short || work.title} → ${strand.name}`,
    seedQuote: work.see ?? work.ins,
  };
}

export function getWorkNarrative(work: WorkItem, graph?: PortfolioGraph): WorkNarrative {
  const note = Object.hasOwn(CURATORIAL_NOTES, work.id)
    ? CURATORIAL_NOTES[work.id]
    : draftUncuratedNote(work);
  return {
    note,
    strand: DOMAIN_STRANDS[note.primaryStrand],
    chapter: CHAPTER_BY_ID[note.chapterId],
    weightScore: graph ? computeWorkCuratorialWeight(work, graph).score : undefined,
  };
}
