export const MODEL_REGISTRY = [
  {
    id: 'dreamlite',
    label: 'DreamLite (Fast / Default)',
    modelId: 'carlofkl/DreamLite-mobile',
    downloadSizeGB: 3.6,
    estimatedVram: '~5–6 GB',
    defaultSteps: 4,
    heavy: false,
  },
  {
    id: 'bonsai-image',
    label: 'Bonsai Image (Ultra-Light)',
    modelId: 'prism-ml/bonsai-image-ternary-4B-mlx-2bit',
    downloadSizeGB: 3.9,
    estimatedVram: '~5–6 GB',
    defaultSteps: 4,
    heavy: false,
  },
  {
    id: 'qwen-image-2-1',
    label: 'Qwen-Image 2.1 Turbo (GGUF)',
    modelId: 'unsloth/Qwen-Image-2.1-Turbo-GGUF',
    downloadSizeGB: 9.3,
    estimatedVram: '~12–14 GB',
    defaultSteps: 8,
    heavy: false,
  },
  {
    id: 'flux-3-klein',
    label: 'FLUX.3 Klein (GGUF)',
    modelId: 'unsloth/flux-3-image-klein-GGUF',
    downloadSizeGB: 13.1,
    estimatedVram: '~16–18 GB',
    defaultSteps: 4,
    heavy: true,
  },
];

export const UPSCALER_MODEL = {
  id: 'kandinsky-imagesr-2',
  label: 'Kandinsky ImageSR 2.0 (Upscaler)',
  modelId: 'kandinskylab/Kandinsky-ImageSR-2.0-GGUF',
  downloadSizeGB: 4.4,
  estimatedVram: '~6–7 GB',
  defaultSteps: 1,
};

export const ASPECT_RATIOS = [
  { id: '1:1', name: 'Square', width: 1024, height: 1024 },
  { id: '16:9', name: 'Cinema', width: 1024, height: 576 },
  { id: '9:16', name: 'Story', width: 576, height: 1024 },
  { id: '4:3', name: 'Standard', width: 1024, height: 768 },
  { id: '3:4', name: 'Portrait', width: 768, height: 1024 },
  { id: '3:2', name: 'Photo', width: 1024, height: 683 },
  { id: '2:3', name: 'Poster', width: 683, height: 1024 },
];

export const INSPIRE_PROMPTS = [
  'A cinematic portrait of an astronaut botanist in a neon greenhouse, 85mm lens, volumetric light, ultra-detailed',
  'Retro-futurist train station at sunrise with mist, reflective puddles, and art deco signage, high dynamic range',
  'Macro photo of bioluminescent mushrooms in a midnight forest, shallow depth of field, rich texture, moody lighting',
  'Architectural concept render of a floating library above the ocean, dramatic clouds, global illumination, 8k detail',
  'Mythic samurai overlooking a cyberpunk city, rain, anamorphic bokeh, painterly strokes, bold color grading',
];
