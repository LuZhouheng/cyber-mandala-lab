export interface StageParams {
  fov: number;
  heroCamX: number;
  heroCamY: number;
  heroCamZ: number;
  worksCamX: number;
  worksCamY: number;
  worksCamZ: number;
  headStiffness: number;
  armStiffness: number;
  spineStiffness: number;
  damping: number;
  baseK: number;
  hoverK: number;
  boilFps: number;
  outlineWidth: number;
  outlineAmplitude: number;
  outlineColor: string;
  rimIntensity: number;
  keyIntensity: number;
  grainOpacity: number;
  sliceTearStrength: number;
}

export const DEFAULT_PARAMS: StageParams = {
  fov: 34, heroCamX: 0.78, heroCamY: 1.55, heroCamZ: 19.4, worksCamX: -0.6, worksCamY: 0.2, worksCamZ: 14.5,
  headStiffness: 290, armStiffness: 96, spineStiffness: 34, damping: 0.62,
  baseK: 0.11, hoverK: 0.26, boilFps: 8, outlineWidth: 0.42, outlineAmplitude: 0.16, outlineColor: '#1638D6',
  rimIntensity: 3.8, keyIntensity: 4.4, grainOpacity: 0.035, sliceTearStrength: 1,
};

export interface ParamGroup {
  title: string;
  specs: { key: keyof StageParams; min: number; max: number; step: number }[];
}

export const PARAM_GROUPS: ParamGroup[] = [
  {
    title: 'Composition & Camera FOV',
    specs: [
      { key: 'fov', min: 22, max: 60, step: 0.5 }, { key: 'heroCamX', min: -4, max: 4, step: 0.05 },
      { key: 'heroCamY', min: -2, max: 5, step: 0.05 }, { key: 'heroCamZ', min: 8, max: 26, step: 0.1 },
      { key: 'worksCamX', min: -4, max: 6, step: 0.05 }, { key: 'worksCamY', min: -3, max: 3, step: 0.05 },
      { key: 'worksCamZ', min: 6, max: 18, step: 0.1 },
    ],
  },
  {
    title: '3-Tier Spring Rig',
    specs: [
      { key: 'headStiffness', min: 120, max: 420, step: 1 }, { key: 'armStiffness', min: 30, max: 180, step: 1 },
      { key: 'spineStiffness', min: 8, max: 80, step: 1 }, { key: 'damping', min: 0.2, max: 1.4, step: 0.01 },
    ],
  },
  {
    title: 'Fisheye & 8fps Boiling Marker',
    specs: [
      { key: 'baseK', min: 0, max: 0.2, step: 0.005 }, { key: 'hoverK', min: 0, max: 0.35, step: 0.005 },
      { key: 'boilFps', min: 2, max: 24, step: 1 }, { key: 'outlineWidth', min: 0.1, max: 1.2, step: 0.01 },
      { key: 'outlineAmplitude', min: 0, max: 0.6, step: 0.01 },
    ],
  },
  {
    title: '4-Point Lighting & Film',
    specs: [
      { key: 'rimIntensity', min: 0, max: 14, step: 0.1 }, { key: 'keyIntensity', min: 0, max: 8, step: 0.05 },
      { key: 'grainOpacity', min: 0, max: 0.2, step: 0.005 }, { key: 'sliceTearStrength', min: 0, max: 2, step: 0.01 },
    ],
  },
];
