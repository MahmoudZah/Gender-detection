import * as faceapi from "face-api.js";

export type GenderLabel = "Male" | "Female" | "Unknown";

export type GenderChangedDetail = {
  gender: GenderLabel;
  maleProb: number;
  confidence: number;
  source: "model" | "override";
};

export type GenderDetectionOptions = {
  intervalMs?: number;
};

// Simple defaults
const DEFAULTS = {
  intervalMs: 250,
};

// Stabilization settings
const HISTORY_SIZE = 12; // Number of frames to keep
const MIN_CONFIDENCE = 0.6; // Minimum confidence (distance from 50/50) to count a frame
const SMOOTHING_FACTOR = 0.3; // EMA smoothing (lower = more stable)
const UNKNOWN_BAND = 0.1; // 0.4..0.6 => Unknown (prevents confident wrong locks)

let _modelsLoaded = false;
let _modelsLoading: Promise<void> | null = null;

// Load face-api.js models
async function loadModels(): Promise<void> {
  if (_modelsLoaded) return;
  if (_modelsLoading) return _modelsLoading;

  _modelsLoading = (async () => {
    const modelPath = "/models";
    console.log("[Gender] Loading models from", modelPath);

    try {
      await Promise.all([
        faceapi.nets.tinyFaceDetector.loadFromUri(modelPath),
        faceapi.nets.faceLandmark68TinyNet.loadFromUri(modelPath),
        faceapi.nets.ageGenderNet.loadFromUri(modelPath),
      ]);
      _modelsLoaded = true;
      console.log("[Gender] Models loaded successfully");
    } catch (err) {
      console.error("[Gender] Failed to load models:", err);
      throw err;
    }
  })();

  return _modelsLoading;
}

// Get the raw webcam video from the tracking manager (before filters are applied)
function getRawVideo(): HTMLVideoElement | null {
  const trackingManager = (window as any).__needleTrackingManager;
  if (trackingManager?.video) {
    const video = trackingManager.video as HTMLVideoElement;
    if (video.readyState >= 2 && video.videoWidth > 0) {
      return video;
    }
  }
  return null;
}

// Dispatch gender changed event
function dispatchGender(detail: GenderChangedDetail): void {
  window.dispatchEvent(
    new CustomEvent<GenderChangedDetail>("gender-changed", { detail })
  );
}

// Main detection function with TinyFaceDetector + tiny landmarks for better accuracy
async function detectGender(
  video: HTMLVideoElement
): Promise<{ maleProb: number; confidence: number } | null> {
  try {
    // TinyFaceDetector can be sensitive to thresholds. Use a permissive
    // first pass + a more permissive fallback, then pick the best face.
    const pass1 = new faceapi.TinyFaceDetectorOptions({
      inputSize: 320,
      scoreThreshold: 0.3,
    });
    const pass2 = new faceapi.TinyFaceDetectorOptions({
      inputSize: 160,
      scoreThreshold: 0.1,
    });

    const run = async (opts: faceapi.TinyFaceDetectorOptions) => {
      const results = await faceapi
        .detectAllFaces(video, opts)
        .withFaceLandmarks(true)
        .withAgeAndGender();

      if (!results || results.length === 0) return null;
      // Pick highest-score detection
      return results.reduce((best: any, cur: any) =>
        (cur?.detection?.score ?? 0) > (best?.detection?.score ?? 0)
          ? cur
          : best
      );
    };

    const result = (await run(pass1)) ?? (await run(pass2));

    if (!result) {
      return null;
    }

    const { gender, genderProbability } = result;
    // face-api.js returns probability for the predicted gender label.
    // Convert it into a stable male probability in [0..1].
    const maleProb =
      gender === "male" ? genderProbability : 1 - genderProbability;
    const confidence = Math.max(maleProb, 1 - maleProb);

    return {
      maleProb,
      confidence,
    };
  } catch (err) {
    console.warn("[Gender] Detection error:", err);
    return null;
  }
}

export function startGenderDetection(opts: GenderDetectionOptions = {}) {
  const options = { ...DEFAULTS, ...opts };

  let stopped = false;
  let intervalId: number | null = null;

  // Stabilization state
  let stableGender: GenderLabel = "Unknown";
  let smoothedMaleProb = 0.5;
  const history: Array<{ maleProb: number; weight: number }> = [];

  // Manual override (UI calls window.setGenderOverride in main.ts)
  let overrideGender: GenderLabel | null = null;

  const updateUI = (
    gender: GenderLabel,
    maleProb: number,
    confidence: number,
    source: "model" | "override"
  ) => {
    dispatchGender({
      gender,
      maleProb,
      confidence,
      source,
    });
  };

  // Expose override setter for UI (main.ts calls this)
  (window as any).setGenderOverride = (val: string | null) => {
    if (val === null) {
      overrideGender = null;
      return;
    }
    if (val === "Male" || val === "Female") {
      overrideGender = val;
      // Reset stabilization so removing override doesn't instantly snap back
      history.length = 0;
      stableGender = "Unknown";
      smoothedMaleProb = 0.5;
      const maleProb = val === "Male" ? 1 : 0;
      updateUI(val, maleProb, 1, "override");
      return;
    }
    overrideGender = null;
  };

  // Main detection loop
  let videoCheckLogged = false;
  const tick = async () => {
    if (stopped) return;

    if (overrideGender) {
      const maleProb = overrideGender === "Male" ? 1 : 0;
      updateUI(overrideGender, maleProb, 1, "override");
      return;
    }

    // Get raw video from tracking manager (before filters)
    const video = getRawVideo();
    if (!video) {
      if (!videoCheckLogged) {
        console.log("[Gender] Waiting for video element...");
        videoCheckLogged = true;
      }
      if (stableGender !== "Unknown") {
        history.length = 0;
        stableGender = "Unknown";
        smoothedMaleProb = 0.5;
        updateUI("Unknown", 0.5, 0, "model");
      }
      return;
    }
    if (videoCheckLogged) {
      console.log(
        "[Gender] Video ready:",
        video.videoWidth,
        "x",
        video.videoHeight
      );
      videoCheckLogged = false;
    }

    // Ensure models are loaded
    try {
      await loadModels();
    } catch {
      updateUI("Unknown", 0.5, 0, "model");
      return;
    }

    // Detect gender on raw video
    const result = await detectGender(video);

    if (!result) {
      // Drift toward Unknown when face is not found
      smoothedMaleProb = smoothedMaleProb * 0.9 + 0.5 * 0.1;
      const conf = Math.max(smoothedMaleProb, 1 - smoothedMaleProb);
      if (conf < 0.55 && stableGender !== "Unknown") {
        history.length = 0;
        stableGender = "Unknown";
        smoothedMaleProb = 0.5;
        updateUI("Unknown", 0.5, 0, "model");
      } else if (stableGender !== "Unknown") {
        updateUI(stableGender, smoothedMaleProb, conf, "model");
      }
      return;
    }

    // Only add to history if confidence is high enough
    if (result.confidence >= MIN_CONFIDENCE) {
      history.push({ maleProb: result.maleProb, weight: result.confidence });

      // Keep history size limited
      while (history.length > HISTORY_SIZE) {
        history.shift();
      }
    }

    // Weighted average male probability across history
    let weightedSum = 0;
    let totalWeight = 0;
    for (const entry of history) {
      weightedSum += entry.maleProb * entry.weight;
      totalWeight += entry.weight;
    }
    const avgMaleProb = totalWeight > 0 ? weightedSum / totalWeight : 0.5;

    // Smooth maleProb with EMA
    smoothedMaleProb =
      smoothedMaleProb * (1 - SMOOTHING_FACTOR) +
      avgMaleProb * SMOOTHING_FACTOR;

    // Decide label with Unknown band
    if (smoothedMaleProb >= 0.5 + UNKNOWN_BAND) stableGender = "Male";
    else if (smoothedMaleProb <= 0.5 - UNKNOWN_BAND) stableGender = "Female";
    else stableGender = "Unknown";

    const confidence = Math.max(smoothedMaleProb, 1 - smoothedMaleProb);
    updateUI(
      stableGender,
      smoothedMaleProb,
      stableGender === "Unknown" ? 0 : confidence,
      "model"
    );
  };

  // Start the detection loop
  console.log("[Gender] Starting stabilized detection on raw webcam...");
  intervalId = window.setInterval(tick, options.intervalMs);
  tick(); // Run immediately

  // Return stop function
  return () => {
    console.log("[Gender] Stopping detection");
    stopped = true;
    if (intervalId !== null) {
      window.clearInterval(intervalId);
      intervalId = null;
    }
  };
}
