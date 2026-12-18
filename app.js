import { ASPECT_RATIOS, INSPIRE_PROMPTS, MODEL_REGISTRY, UPSCALER_MODEL } from './models.config.js';

const CACHE_MANIFEST_KEY = 'lds-model-manifest-v1';
const CACHE_NAMES_TO_SCAN = ['transformers-cache', 'diffusers-cache'];

const state = {
  selectedModelId: MODEL_REGISTRY[0].id,
  selectedRatioId: ASPECT_RATIOS[0].id,
  modelState: 'not_downloaded',
  progress: 0,
  downloadedGB: 0,
  freeSpaceGB: null,
  activeModelId: null,
  activePipeline: null,
  upscalerPipeline: null,
  history: [],
  latestSeed: null,
  inspirerIndex: 0,
  webgpuAvailable: Boolean(navigator.gpu),
  isGenerating: false,
  modules: null,
};

const el = {
  fileProtocolBanner: document.getElementById('fileProtocolBanner'),
  statusPill: document.getElementById('statusPill'),
  modelSelect: document.getElementById('modelSelect'),
  clearCacheButton: document.getElementById('clearCacheButton'),
  storageStrip: document.getElementById('storageStrip'),
  promptInput: document.getElementById('promptInput'),
  inspireButton: document.getElementById('inspireButton'),
  ratioGrid: document.getElementById('ratioGrid'),
  seedInput: document.getElementById('seedInput'),
  randomSeedCheckbox: document.getElementById('randomSeedCheckbox'),
  stepsRange: document.getElementById('stepsRange'),
  stepsInput: document.getElementById('stepsInput'),
  primaryActionButton: document.getElementById('primaryActionButton'),
  generateImageButton: document.getElementById('generateImageButton'),
  previewState: document.getElementById('previewState'),
  generatingState: document.getElementById('generatingState'),
  generationText: document.getElementById('generationText'),
  generationProgressBar: document.getElementById('generationProgressBar'),
  resultState: document.getElementById('resultState'),
  resultImage: document.getElementById('resultImage'),
  downloadButton: document.getElementById('downloadButton'),
  copySeedButton: document.getElementById('copySeedButton'),
  upscale2Button: document.getElementById('upscale2Button'),
  upscale4Button: document.getElementById('upscale4Button'),
  historyStrip: document.getElementById('historyStrip'),
  webgpuNotice: document.getElementById('webgpuNotice'),
};

init();

async function init() {
  if (window.location.protocol === 'file:') {
    el.fileProtocolBanner.classList.remove('hidden');
  }

  renderModelOptions();
  renderRatioGrid();
  bindEvents();
  
  // Request persistent storage quota
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch (error) {
      console.warn('Storage persistence request failed:', error);
    }
  }
  
  await updateStorageEstimate();
  await syncSelectedModelState();
  setPromptSample(INSPIRE_PROMPTS[0]);

  if (!state.webgpuAvailable) {
    disableForNoWebGpu();
  }
}

function renderModelOptions() {
  el.modelSelect.innerHTML = MODEL_REGISTRY.map(
    (model) =>
      `<option value="${model.id}">${model.label} • ${model.downloadSizeGB.toFixed(1)} GB • ${model.estimatedVram}</option>`,
  ).join('');
}

function renderRatioGrid() {
  el.ratioGrid.innerHTML = '';
  for (const ratio of ASPECT_RATIOS) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `ratio-button${ratio.id === state.selectedRatioId ? ' active' : ''}`;
    button.setAttribute('role', 'radio');
    button.setAttribute('aria-checked', String(ratio.id === state.selectedRatioId));
    button.dataset.ratioId = ratio.id;
    button.innerHTML = `<strong>${ratio.id}</strong><span class="ratio-name">${ratio.name}</span>`;
    button.addEventListener('click', () => {
      state.selectedRatioId = ratio.id;
      for (const node of el.ratioGrid.querySelectorAll('.ratio-button')) {
        const active = node.dataset.ratioId === ratio.id;
        node.classList.toggle('active', active);
        node.setAttribute('aria-checked', String(active));
      }
    });
    el.ratioGrid.appendChild(button);
  }
}

function bindEvents() {
  el.modelSelect.addEventListener('change', async (event) => {
    state.selectedModelId = event.target.value;
    syncStepsToModelDefault();
    await updateStorageEstimate();
    await syncSelectedModelState();
  });

  el.clearCacheButton.addEventListener('click', clearSelectedCache);

  el.inspireButton.addEventListener('click', () => {
    state.inspirerIndex = (state.inspirerIndex + 1) % INSPIRE_PROMPTS.length;
    setPromptSample(INSPIRE_PROMPTS[state.inspirerIndex]);
  });

  el.stepsRange.addEventListener('input', () => {
    el.stepsInput.value = el.stepsRange.value;
  });

  el.stepsInput.addEventListener('input', () => {
    const value = Number(el.stepsInput.value || 1);
    el.stepsRange.value = String(Math.max(1, Math.min(30, value)));
  });

  el.primaryActionButton.addEventListener('click', async () => {
    if (!state.webgpuAvailable || state.isGenerating) {
      return;
    }

    if (state.modelState === 'not_downloaded') {
      await downloadSelectedModel();
      return;
    }

    if (state.modelState === 'cached_unloaded') {
      await loadSelectedModelIntoMemory();
      return;
    }

    if (state.modelState === 'ready') {
      await generateImage();
    }
  });

  el.generateImageButton.addEventListener('click', async () => {
    if (!state.webgpuAvailable || state.isGenerating) {
      return;
    }
    if (state.modelState === 'ready') {
      await generateImage();
    }
  });

  el.downloadButton.addEventListener('click', downloadCurrentResult);
  el.copySeedButton.addEventListener('click', copySeed);
  el.upscale2Button.addEventListener('click', () => upscaleResult(2));
  el.upscale4Button.addEventListener('click', () => upscaleResult(4));
}

function disableForNoWebGpu() {
  el.webgpuNotice.classList.remove('hidden');
  el.webgpuNotice.textContent =
    'WebGPU is not available in this browser. Use desktop Chrome or Edge with WebGPU enabled to generate images.';

  for (const node of [
    el.modelSelect,
    el.clearCacheButton,
    el.promptInput,
    el.inspireButton,
    el.seedInput,
    el.randomSeedCheckbox,
    el.stepsRange,
    el.stepsInput,
    el.primaryActionButton,
    el.generateImageButton,
  ]) {
    node.disabled = true;
  }
  setModelState('not_downloaded');
}

function syncStepsToModelDefault() {
  const model = getSelectedModel();
  el.stepsRange.value = String(model.defaultSteps);
  el.stepsInput.value = String(model.defaultSteps);
}

async function syncSelectedModelState() {
  const model = getSelectedModel();
  const cached = await isModelCached(model.id);
  if (state.activeModelId === model.id && state.activePipeline) {
    setModelState('ready');
  } else {
    setModelState(cached ? 'cached_unloaded' : 'not_downloaded');
  }
  renderStorageStrip();
}

function setModelState(next, progress = 0, downloadedGB = 0) {
  state.modelState = next;
  state.progress = progress;
  state.downloadedGB = downloadedGB;

  el.statusPill.className = 'status-pill';
  if (next === 'not_downloaded') {
    el.statusPill.classList.add('status-not-cached');
    el.statusPill.textContent = 'Not Cached';
    el.primaryActionButton.textContent = `Download Model (${getSelectedModel().downloadSizeGB.toFixed(1)} GB)`;
    el.primaryActionButton.disabled = !state.webgpuAvailable;
    el.clearCacheButton.disabled = true;
    el.generateImageButton.disabled = true;
  } else if (next === 'downloading') {
    el.statusPill.classList.add('status-downloading');
    el.statusPill.textContent = `Downloading… ${Math.round(progress * 100)}%`;
    el.primaryActionButton.disabled = true;
    el.primaryActionButton.textContent = `Downloading… ${Math.round(progress * 100)}%`;
    el.clearCacheButton.disabled = true;
    el.generateImageButton.disabled = true;
  } else if (next === 'cached_unloaded') {
    el.statusPill.classList.add('status-cached');
    el.statusPill.textContent = 'Cached on Disk';
    el.primaryActionButton.disabled = !state.webgpuAvailable;
    el.primaryActionButton.textContent = `Load into Memory (${getSelectedModel().estimatedVram})`;
    el.clearCacheButton.disabled = false;
    el.generateImageButton.disabled = true;
  } else if (next === 'ready') {
    el.statusPill.classList.add('status-ready');
    el.statusPill.textContent = '● Ready (GPU)';
    el.primaryActionButton.disabled = true;
    el.primaryActionButton.textContent = 'Model Loaded in Memory';
    el.clearCacheButton.disabled = false;
    el.generateImageButton.disabled = !state.webgpuAvailable;
  }

  renderStorageStrip();
}

function renderStorageStrip() {
  const model = getSelectedModel();
  const free = typeof state.freeSpaceGB === 'number' ? `${state.freeSpaceGB.toFixed(1)} GB` : 'Unknown';
  const storageLow = typeof state.freeSpaceGB === 'number' && state.freeSpaceGB < model.downloadSizeGB;
  
  const downloadingText =
    state.modelState === 'downloading'
      ? `<br/>Downloading… ${(state.progress * 100).toFixed(0)}% • ${state.downloadedGB.toFixed(1)} / ${model.downloadSizeGB.toFixed(1)} GB`
      : '';

  // Build all relevant warnings
  const warnings = [];
  
  if (storageLow) {
    warnings.push(`⚠️ Browser free quota (${free}) may be too low for this ${model.downloadSizeGB.toFixed(1)} GB model.`);
  }
  
  if (model.heavy && !storageLow) {
    warnings.push(`⚠️ Heavyweight model (${model.downloadSizeGB.toFixed(1)} GB). Expect high VRAM pressure.`);
  }
  
  // For FLUX.3 Klein specifically, also mention quota even if not strictly storageLow
  if (model.id === 'flux-3-klein' && free !== 'Unknown') {
    const freeNum = parseFloat(free);
    if (freeNum < 15) {
      warnings.push(`⚠️ FLUX.3 Klein (13.1 GB) may exceed available quota. Consider freeing disk space first.`);
    }
  }

  const warningHtml = warnings.length > 0 
    ? warnings.map(w => `<div class="storage-warning">${w}</div>`).join('')
    : '';

  el.storageStrip.innerHTML = `
    <div>Model Size: <strong>${model.downloadSizeGB.toFixed(1)} GB</strong> • Est. VRAM/RAM: <strong>${model.estimatedVram}</strong></div>
    <div>Free: <strong>${free}</strong></div>
    ${warningHtml}
    ${downloadingText}
  `;
}

async function updateStorageEstimate() {
  if (!navigator.storage?.estimate) {
    state.freeSpaceGB = null;
    renderStorageStrip();
    return;
  }

  const estimate = await navigator.storage.estimate();
  if (!estimate.quota || typeof estimate.usage !== 'number') {
    state.freeSpaceGB = null;
  } else {
    state.freeSpaceGB = Math.max(0, (estimate.quota - estimate.usage) / 1024 ** 3);
  }
  renderStorageStrip();
}

async function downloadSelectedModel() {
  const model = getSelectedModel();
  
  // Request persistent storage
  if (navigator.storage?.persist) {
    try {
      await navigator.storage.persist();
    } catch (error) {
      console.warn('Storage persistence request failed:', error);
    }
  }
  
  setModelState('downloading', 0, 0);

  try {
    const modules = await getDiffusersModules();
    const tempPipeline = await createPipeline(modules, model.modelId, onProgressUpdate(model));
    await setModelCached(model.id, true);
    await disposePipeline(tempPipeline);
    setModelState('cached_unloaded');
  } catch (error) {
    console.error(error);
    
    // Check if it's a quota exceeded error
    if (error.name === 'QuotaExceededError' || error.message?.includes('QuotaExceededError')) {
      alert(`Download failed: Browser storage quota exceeded. This model (${model.downloadSizeGB.toFixed(1)} GB) requires more space than currently available.`);
    } else {
      alert(`Model download failed: ${error.message}`);
    }
    
    setModelState((await isModelCached(model.id)) ? 'cached_unloaded' : 'not_downloaded');
  } finally {
    await updateStorageEstimate();
  }
}

async function loadSelectedModelIntoMemory() {
  const model = getSelectedModel();
  try {
    await unloadCurrentModelIfDifferent(model.id);
    setGeneratingState(true, 'Loading model into GPU memory…', 0);
    const modules = await getDiffusersModules();
    state.activePipeline = await createPipeline(modules, model.modelId, onProgressUpdate(model));
    state.activeModelId = model.id;
    setGeneratingState(false);
    setModelState('ready');
  } catch (error) {
    console.error(error);
    setGeneratingState(false);
    setModelState('cached_unloaded');
    alert(`Unable to load model: ${error.message}`);
  }
}

async function unloadCurrentModelIfDifferent(nextModelId) {
  if (!state.activePipeline) {
    return;
  }
  if (state.activeModelId === nextModelId) {
    return;
  }
  await disposePipeline(state.activePipeline);
  state.activePipeline = null;
  state.activeModelId = null;
}

function onProgressUpdate(model) {
  return (event = {}) => {
    const progress = clamp01(
      Number(event.progress ?? (event.loaded && event.total ? event.loaded / event.total : 0)) || 0,
    );
    const downloaded = progress * model.downloadSizeGB;
    if (state.modelState === 'downloading') {
      setModelState('downloading', progress, downloaded);
    } else if (state.isGenerating) {
      setGeneratingState(true, `Step ${Math.max(1, Math.round(progress * Number(el.stepsInput.value)))} / ${el.stepsInput.value}`, progress);
    }
  };
}

async function generateImage() {
  const model = getSelectedModel();
  if (!state.activePipeline || state.activeModelId !== model.id) {
    await loadSelectedModelIntoMemory();
  }

  if (!state.activePipeline) {
    return;
  }

  state.isGenerating = true;
  setGeneratingState(true, 'Generating image…', 0);

  try {
    const ratio = getSelectedRatio();
    const seed = getSeed();
    state.latestSeed = seed;

    const options = {
      width: ratio.width,
      height: ratio.height,
      num_inference_steps: Number(el.stepsInput.value),
      seed,
      guidance_scale: 3.5,
      progress_callback: onProgressUpdate(model),
    };

    const result = await runTextToImage(state.activePipeline, el.promptInput.value.trim(), options);
    const imageUrl = await toImageUrl(result);
    if (!imageUrl) {
      throw new Error('No image output returned by pipeline.');
    }

    el.resultImage.src = imageUrl;
    el.previewState.classList.add('hidden');
    el.resultState.classList.remove('hidden');
    addHistory(imageUrl);
    setGeneratingState(false);
    setModelState('ready');
  } catch (error) {
    console.error(error);
    setGeneratingState(false);
    setModelState('ready');
    alert(`Generation failed: ${error.message}`);
  } finally {
    state.isGenerating = false;
  }
}

function setGeneratingState(show, text = '', progress = 0) {
  if (!show) {
    el.generatingState.classList.add('hidden');
    el.generationProgressBar.style.width = '0%';
    return;
  }

  el.generatingState.classList.remove('hidden');
  el.generationText.textContent = text;
  el.generationProgressBar.style.width = `${Math.max(0, Math.min(100, progress * 100))}%`;
}

function addHistory(imageUrl) {
  state.history.unshift(imageUrl);
  state.history = state.history.slice(0, 12);
  el.historyStrip.innerHTML = '';
  state.history.forEach((url) => {
    const button = document.createElement('button');
    button.type = 'button';
    const img = document.createElement('img');
    img.src = url;
    img.alt = 'Generated history thumbnail';
    button.appendChild(img);
    button.addEventListener('click', () => {
      el.resultImage.src = url;
      el.resultState.classList.remove('hidden');
      el.previewState.classList.add('hidden');
    });
    el.historyStrip.appendChild(button);
  });
}

async function downloadCurrentResult() {
  if (!el.resultImage.src) {
    return;
  }
  const link = document.createElement('a');
  link.href = el.resultImage.src;
  link.download = `local-diffusers-studio-${Date.now()}.png`;
  link.click();
}

async function copySeed() {
  if (state.latestSeed == null) {
    return;
  }
  try {
    await navigator.clipboard.writeText(String(state.latestSeed));
  } catch {
    alert(`Seed: ${state.latestSeed}`);
  }
}

async function upscaleResult(scale) {
  if (!el.resultImage.src) {
    return;
  }

  setGeneratingState(true, `Upscaling ${scale}×…`, 0.1);
  try {
    const modules = await getDiffusersModules();
    if (!state.upscalerPipeline) {
      state.upscalerPipeline = await createPipeline(modules, UPSCALER_MODEL.modelId, ({ progress = 0 }) => {
        setGeneratingState(true, `Loading upscaler… ${(progress * 100).toFixed(0)}%`, progress);
      });
    }

    const generated = await runImageUpscale(state.upscalerPipeline, el.resultImage.src, scale);
    const upscaledUrl = (await toImageUrl(generated)) || (await browserUpscale(el.resultImage.src, scale));
    el.resultImage.src = upscaledUrl;
    addHistory(upscaledUrl);
  } catch (error) {
    console.warn('Model upscaler unavailable, using browser upscale fallback.', error);
    const fallbackUrl = await browserUpscale(el.resultImage.src, scale);
    el.resultImage.src = fallbackUrl;
    addHistory(fallbackUrl);
  } finally {
    setGeneratingState(false);
  }
}

async function browserUpscale(src, scale) {
  const img = await loadImage(src);
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(4096, img.naturalWidth * scale);
  canvas.height = Math.min(4096, img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function clearSelectedCache() {
  const model = getSelectedModel();

  if (state.activeModelId === model.id && state.activePipeline) {
    await disposePipeline(state.activePipeline);
    state.activePipeline = null;
    state.activeModelId = null;
  }

  await setModelCached(model.id, false);
  await clearModelCacheEntries(model);
  await updateStorageEstimate();
  await syncSelectedModelState();
}

async function clearModelCacheEntries(model) {
  if (!('caches' in window)) {
    return;
  }

  const cacheNames = await caches.keys();
  for (const name of cacheNames) {
    if (!CACHE_NAMES_TO_SCAN.some((candidate) => name.includes(candidate))) {
      continue;
    }
    const cache = await caches.open(name);
    const requests = await cache.keys();
    await Promise.all(
      requests
        .filter((req) => req.url.includes(model.modelId) || req.url.includes(model.id))
        .map((req) => cache.delete(req)),
    );
  }
}

async function getDiffusersModules() {
  if (state.modules) {
    return state.modules;
  }

  const attempts = [
    () => import('https://cdn.jsdelivr.net/npm/@huggingface/diffusers/+esm'),
    () => import('https://cdn.jsdelivr.net/npm/@xenova/transformers@2.17.2/+esm'),
  ];

  const errors = [];
  for (const attempt of attempts) {
    try {
      const module = await attempt();
      state.modules = module;
      return module;
    } catch (error) {
      errors.push(error);
    }
  }

  throw new Error(`Unable to load diffusers.js module: ${errors.map((e) => e.message).join(' | ')}`);
}

async function createPipeline(modules, modelId, progress_callback) {
  try {
    // Try with device option first (most models support this)
    if (typeof modules.DiffusionPipeline?.from_pretrained === 'function') {
      return await modules.DiffusionPipeline.from_pretrained(modelId, {
        device: 'webgpu',
      });
    }

    if (typeof modules.pipeline === 'function') {
      return await modules.pipeline('text-to-image', modelId, {
        device: 'webgpu',
      });
    }

    throw new Error('No compatible text-to-image pipeline constructor found.');
  } catch (error) {
    console.error('Pipeline creation error:', error);
    // If webgpu fails, try without device specification
    if (error.message?.includes('webgpu') || error.message?.includes('gpu')) {
      console.warn('WebGPU initialization failed, retrying without device specification...');
      
      if (typeof modules.DiffusionPipeline?.from_pretrained === 'function') {
        return await modules.DiffusionPipeline.from_pretrained(modelId);
      }

      if (typeof modules.pipeline === 'function') {
        return await modules.pipeline('text-to-image', modelId);
      }
    }
    throw error;
  }
}

async function runTextToImage(pipeline, prompt, options) {
  // Sanitize options - only pass essential parameters
  const sanitizedOptions = {
    num_inference_steps: options?.num_inference_steps || 4,
  };

  // Conditionally add optional parameters if they're valid
  if (options?.width) sanitizedOptions.height = options.height;
  if (options?.height) sanitizedOptions.width = options.width;
  if (options?.seed !== undefined) sanitizedOptions.seed = options.seed;

  try {
    if (typeof pipeline === 'function') {
      return await pipeline(prompt || 'A highly detailed cinematic concept art render', sanitizedOptions);
    }
    if (typeof pipeline.generate === 'function') {
      return await pipeline.generate(prompt || 'A highly detailed cinematic concept art render', sanitizedOptions);
    }
    if (typeof pipeline.run === 'function') {
      return await pipeline.run(prompt || 'A highly detailed cinematic concept art render', sanitizedOptions);
    }
  } catch (error) {
    console.error('Pipeline execution error:', error);
    // Retry with minimal options
    if (error.message?.includes('weak map') || error.message?.includes('WeakMap')) {
      console.warn('Retrying with minimal options...');
      const minimalOptions = { num_inference_steps: options?.num_inference_steps || 4 };
      
      if (typeof pipeline === 'function') {
        return await pipeline(prompt || 'A highly detailed cinematic concept art render', minimalOptions);
      }
      if (typeof pipeline.generate === 'function') {
        return await pipeline.generate(prompt || 'A highly detailed cinematic concept art render', minimalOptions);
      }
      if (typeof pipeline.run === 'function') {
        return await pipeline.run(prompt || 'A highly detailed cinematic concept art render', minimalOptions);
      }
    }
    throw error;
  }

  throw new Error('Unsupported pipeline execution API.');
}

async function runImageUpscale(pipeline, imageSrc, scale) {
  if (typeof pipeline === 'function') {
    return pipeline(imageSrc, { num_inference_steps: 1, scale, progress_callback: ({ progress = 0 }) => progress });
  }
  if (typeof pipeline.generate === 'function') {
    return pipeline.generate(imageSrc, { num_inference_steps: 1, scale });
  }
  throw new Error('Unsupported upscaler API.');
}

async function toImageUrl(result) {
  const image = unwrapResultImage(result);
  if (!image) {
    return null;
  }

  if (typeof image === 'string') {
    return image;
  }

  if (image instanceof HTMLImageElement) {
    return image.src;
  }

  if (image instanceof HTMLCanvasElement) {
    return image.toDataURL('image/png');
  }

  if (image instanceof ImageBitmap) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  if (image instanceof ImageData) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    canvas.getContext('2d').putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }

  if (image instanceof Blob) {
    return URL.createObjectURL(image);
  }

  if (image.data && image.width && image.height) {
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const ctx = canvas.getContext('2d');
    const data = image.data instanceof Uint8ClampedArray ? image.data : new Uint8ClampedArray(image.data);
    ctx.putImageData(new ImageData(data, image.width, image.height), 0, 0);
    return canvas.toDataURL('image/png');
  }

  return null;
}

function unwrapResultImage(result) {
  if (!result) {
    return null;
  }
  if (Array.isArray(result)) {
    return result[0];
  }
  if (result.images?.length) {
    return result.images[0];
  }
  if (result.image) {
    return result.image;
  }
  if (result.output?.images?.length) {
    return result.output.images[0];
  }
  return result;
}

async function disposePipeline(pipeline) {
  if (!pipeline) {
    return;
  }
  if (typeof pipeline.dispose === 'function') {
    await pipeline.dispose();
    return;
  }
  if (typeof pipeline.release === 'function') {
    await pipeline.release();
  }
}

function getSeed() {
  if (el.randomSeedCheckbox.checked) {
    const random = Math.floor(Math.random() * 2_147_483_647);
    el.seedInput.value = String(random);
    return random;
  }
  const seed = Number(el.seedInput.value);
  if (!Number.isFinite(seed)) {
    return 0;
  }
  return Math.max(0, Math.min(2_147_483_647, Math.floor(seed)));
}

function setPromptSample(value) {
  el.promptInput.value = value;
}

function getSelectedModel() {
  return MODEL_REGISTRY.find((model) => model.id === state.selectedModelId) ?? MODEL_REGISTRY[0];
}

function getSelectedRatio() {
  return ASPECT_RATIOS.find((ratio) => ratio.id === state.selectedRatioId) ?? ASPECT_RATIOS[0];
}

function readManifest() {
  const raw = localStorage.getItem(CACHE_MANIFEST_KEY);
  if (!raw) {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function writeManifest(manifest) {
  localStorage.setItem(CACHE_MANIFEST_KEY, JSON.stringify(manifest));
}

async function isModelCached(modelId) {
  return Boolean(readManifest()[modelId]);
}

async function setModelCached(modelId, cached) {
  const manifest = readManifest();
  if (cached) {
    manifest[modelId] = { timestamp: Date.now() };
  } else {
    delete manifest[modelId];
  }
  writeManifest(manifest);
}

function clamp01(value) {
  return Math.max(0, Math.min(1, value));
}

async function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = reject;
    image.src = src;
  });
}
