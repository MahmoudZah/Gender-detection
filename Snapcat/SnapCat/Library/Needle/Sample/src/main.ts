import { Object3D } from "three";
// Import facefilter to trigger auto-initialization
import "@needle-tools/facefilter";
// Import custom component (registers it with Needle Engine)
import { FaceFilterMenu } from "./scripts/FaceFilterMenu";
import { startGenderDetection } from "./genderDetection";

// When needle-engine is ready, instantiate FaceFilterMenu component
document.addEventListener("DOMContentLoaded", () => {
  const needleEngine = document.querySelector("needle-engine") as any;
  if (needleEngine) {
    needleEngine.addEventListener("ready", () => {
      const context = needleEngine.context;
      if (!context?.scene) return;

      // Find and expose the tracking manager globally for gender detection
      context.scene.traverse((obj: any) => {
        if (obj.userData?.components) {
          for (const comp of obj.userData.components) {
            if (comp.constructor?.name === "NeedleFilterTrackingManager") {
              (window as any).__needleTrackingManager = comp;
              console.log(
                "Tracking manager exposed globally, video:",
                !!comp.video
              );
            }
          }
        }
      });

      // Create FaceFilterMenu - it will find the tracking manager and use Unity's configured filters
      const menuObj = new Object3D();
      menuObj.name = "FaceFilterMenuManager";
      context.scene.add(menuObj);
      const menu = menuObj.addComponent(FaceFilterMenu);
      console.log("FaceFilterMenu component instantiated", menu);

      // Start gender detection AFTER needle-engine is ready and webcam is set up
      // Wait a bit for the webcam stream to be fully attached
      setTimeout(() => {
        startGenderDetection();
        console.log("[genderDetection] Started after needle-engine ready");
      }, 500);
    });
  }
});

// Show the gender UI once the page loads
window.addEventListener("DOMContentLoaded", () => {
  const ui = document.getElementById("genderUI");
  if (ui) ui.style.display = "block";
});

// Minimal bridge for UI/logic:
// - keeps latest gender state on the <needle-engine> element as attributes
// - does NOT block anything when "Unknown"
// - updates the visible gender UI overlay
window.addEventListener("gender-changed", (ev: Event) => {
  const e = ev as CustomEvent<{
    gender: string;
    maleProb: number;
    confidence?: number;
  }>;
  const needle = document.querySelector("needle-engine") as HTMLElement | null;
  if (!needle || !e.detail) return;
  needle.setAttribute("data-gender", e.detail.gender);
  needle.setAttribute("data-male-prob", String(e.detail.maleProb));
  if (typeof e.detail.confidence === "number")
    needle.setAttribute("data-gender-confidence", String(e.detail.confidence));
  (window as any).__needleGender = e.detail;

  // Update the visible gender UI
  const genderValue = document.getElementById("genderValue");
  const genderConfidence = document.getElementById("genderConfidence");
  if (genderValue) genderValue.textContent = e.detail.gender;
  if (genderConfidence) {
    if (
      e.detail.gender === "Unknown" ||
      typeof e.detail.confidence !== "number" ||
      e.detail.confidence <= 0
    ) {
      genderConfidence.textContent = "-";
    } else {
      genderConfidence.textContent = `${(e.detail.confidence * 100).toFixed(0)}%`;
    }
  }
});

// Wire up the manual override UI controls
window.addEventListener("DOMContentLoaded", () => {
  const toggle = document.getElementById(
    "genderOverrideToggle"
  ) as HTMLInputElement | null;
  const select = document.getElementById(
    "genderOverrideSelect"
  ) as HTMLSelectElement | null;
  if (!toggle || !select) return;

  toggle.addEventListener("change", () => {
    if (toggle.checked) {
      select.style.display = "inline-block";
      const val = select.value || null;
      (window as any).setGenderOverride(val === "" ? null : val);
    } else {
      select.style.display = "none";
      (window as any).setGenderOverride(null);
    }
  });

  select.addEventListener("change", () => {
    if (!toggle.checked) return;
    const val = select.value || null;
    (window as any).setGenderOverride(val === "" ? null : val);
  });
});
