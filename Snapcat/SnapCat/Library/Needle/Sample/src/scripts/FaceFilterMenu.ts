import {
  Behaviour,
  findObjectsOfType,
  serializable,
  AssetReference,
} from "@needle-tools/engine";

/**
 * Filter Set Manager
 *
 * Manages multiple filter sets that can be swapped on a single NeedleFilterTrackingManager.
 * Define your filter sets in Unity, then use the Switch Set button to toggle between them.
 *
 * **Unity Setup:**
 * 1. Add this component to a GameObject
 * 2. Add filters to filterSet1 and filterSet2 arrays
 * 3. The component will find the NeedleFilterTrackingManager automatically
 */
export class FaceFilterMenu extends Behaviour {
  /** First set of filters (e.g., 3D models) */
  @serializable(AssetReference)
  filterSet1: AssetReference[] = [];

  /** Second set of filters (e.g., face textures) */
  @serializable(AssetReference)
  filterSet2: AssetReference[] = [];

  private trackingManager: any = null;
  private activeSetIndex: number = 0;
  private transparencySlider: HTMLElement | null = null;
  private currentOpacity: number = 1;
  private patchedMaterials: Set<any> = new Set();
  private setIndicator: HTMLSpanElement | null = null;

  start() {
    // Find the tracking manager
    this.trackingManager = this.findTrackingManager();

    if (this.trackingManager) {
      // Disable built-in menu button
      this.trackingManager.createMenuButton = false;

      // If filter sets are defined, use them; otherwise use manager's existing filters as set 1
      if (this.filterSet1.length === 0 && this.trackingManager.filters) {
        // Copy existing filters as set 1 if none defined
        this.filterSet1 = [...this.trackingManager.filters];
      }

      // Apply the initial filter set
      this.applyFilterSet(0);
    }

    this.setupMenu();
    this.setupTransparencySlider();
  }

  onDestroy() {
    if (this.transparencySlider?.parentElement) {
      this.transparencySlider.remove();
    }
    const indicator = document.getElementById("filter-set-indicator");
    indicator?.remove();
  }

  private findTrackingManager(): any {
    const allBehaviours = findObjectsOfType(Behaviour);
    return (
      allBehaviours.find(
        (b) => b.constructor.name === "NeedleFilterTrackingManager"
      ) || null
    );
  }

  private getFilterSets(): AssetReference[][] {
    const sets: AssetReference[][] = [];
    if (this.filterSet1.length > 0) sets.push(this.filterSet1);
    if (this.filterSet2.length > 0) sets.push(this.filterSet2);
    return sets;
  }

  private applyFilterSet(index: number) {
    const sets = this.getFilterSets();
    if (index < 0 || index >= sets.length || !this.trackingManager) return;

    // Swap the filters array on the tracking manager
    this.trackingManager.filters = sets[index];

    // Select the first filter in the new set
    this.trackingManager.select(0);

    this.activeSetIndex = index;
    this.updateSetIndicator();
    console.log(
      `FaceFilterMenu: Switched to filter set ${index + 1} (${
        sets[index].length
      } filters)`
    );
  }

  private switchToNextSet() {
    const sets = this.getFilterSets();
    if (sets.length <= 1) return;

    const nextIndex = (this.activeSetIndex + 1) % sets.length;
    this.applyFilterSet(nextIndex);
  }

  private updateSetIndicator() {
    const sets = this.getFilterSets();
    if (this.setIndicator && sets.length > 1) {
      this.setIndicator.textContent = `Set ${this.activeSetIndex + 1}/${
        sets.length
      }`;
    }
  }

  private setupMenu() {
    // Add Previous Filter button
    this.context.menu.appendChild({
      icon: "arrow_back",
      label: "Previous Filter",
      onClick: () => this.onPreviousFilter(),
    });

    // Add Next Filter button
    this.context.menu.appendChild({
      icon: "arrow_forward",
      label: "Next Filter",
      onClick: () => this.onNextFilter(),
    });

    // Add Switch Set button (only if multiple sets exist)
    const sets = this.getFilterSets();
    if (sets.length > 1) {
      this.context.menu.appendChild({
        icon: "swap_horiz",
        label: "Switch Set",
        onClick: () => this.switchToNextSet(),
      });
      this.createSetIndicator();
    }
  }

  private createSetIndicator() {
    const sets = this.getFilterSets();
    const indicator = document.createElement("div");
    indicator.id = "filter-set-indicator";
    indicator.innerHTML = `
            <style>
                #filter-set-indicator {
                    position: fixed;
                    top: 20px;
                    left: 50%;
                    transform: translateX(-50%);
                    background: rgba(0, 0, 0, 0.6);
                    backdrop-filter: blur(12px);
                    -webkit-backdrop-filter: blur(12px);
                    padding: 8px 16px;
                    border-radius: 20px;
                    color: white;
                    font-family: 'Inter', 'Segoe UI', system-ui, sans-serif;
                    font-size: 14px;
                    font-weight: 500;
                    z-index: 1000;
                    box-shadow: 0 2px 12px rgba(0, 0, 0, 0.2);
                }
            </style>
            <span id="set-indicator-text">Set 1/${sets.length}</span>
        `;
    document.body.appendChild(indicator);
    this.setIndicator = document.getElementById("set-indicator-text");
  }

  private setupTransparencySlider() {
    // Create container
    this.transparencySlider = document.createElement("div");
    this.transparencySlider.id = "transparency-slider-container";

    // Add styles
    const style = document.createElement("style");
    style.textContent = `
      #transparency-slider-container {
        position: fixed;
        bottom: 80px;
        left: 50%;
        transform: translateX(-50%);
        display: flex;
        align-items: center;
        gap: 12px;
        z-index: 1000;
        font-family: 'Inter', 'Segoe UI', system-ui, -apple-system, sans-serif;
        background: rgba(0, 0, 0, 0.5);
        backdrop-filter: blur(12px);
        -webkit-backdrop-filter: blur(12px);
        padding: 10px 16px;
        border-radius: 24px;
        box-shadow: 0 4px 24px rgba(0, 0, 0, 0.2);
      }
      #transparency-slider-container label {
        color: white;
        font-size: 13px;
        font-weight: 500;
        white-space: nowrap;
      }
      #transparency-slider-container input[type="range"] {
        -webkit-appearance: none;
        appearance: none;
        width: 120px;
        height: 6px;
        border-radius: 3px;
        background: rgba(255, 255, 255, 0.3);
        outline: none;
        cursor: pointer;
      }
      #transparency-slider-container input[type="range"]::-webkit-slider-thumb {
        -webkit-appearance: none;
        appearance: none;
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: white;
        cursor: pointer;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
      }
      #transparency-slider-container input[type="range"]::-moz-range-thumb {
        width: 18px;
        height: 18px;
        border-radius: 50%;
        background: white;
        cursor: pointer;
        border: none;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.3);
      }
      #transparency-slider-container .value-display {
        color: white;
        font-size: 13px;
        font-weight: 500;
        min-width: 40px;
        text-align: center;
      }
    `;
    document.head.appendChild(style);

    // Create elements directly
    const label = document.createElement("label");
    label.textContent = "Opacity";

    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "100";
    slider.value = "100";

    const valueDisplay = document.createElement("span");
    valueDisplay.className = "value-display";
    valueDisplay.textContent = "100%";

    // Append elements
    this.transparencySlider.appendChild(label);
    this.transparencySlider.appendChild(slider);
    this.transparencySlider.appendChild(valueDisplay);
    document.body.appendChild(this.transparencySlider);

    // Add event listener directly to the slider element
    slider.addEventListener("input", () => {
      const value = parseInt(slider.value);
      valueDisplay.textContent = `${value}%`;
      this.currentOpacity = value / 100;
      console.log(
        `Opacity slider: ${value}%, tracking manager found: ${!!this
          .trackingManager}`
      );
      this.setFilterTransparency(this.currentOpacity);
    });

    console.log("Transparency slider setup complete");
  }

  update() {
    if (this.currentOpacity < 1) {
      this.setFilterTransparency(this.currentOpacity);
    }
  }

  private setFilterTransparency(opacity: number) {
    if (!this.trackingManager) {
      this.trackingManager = this.findTrackingManager();
      if (!this.trackingManager) {
        console.log("setFilterTransparency: No tracking manager found");
        return;
      }
    }

    let objectsUpdated = 0;

    // Get active face objects from tracking manager
    const faceObjects = this.trackingManager.getActiveFaceObjects?.();
    if (faceObjects?.length > 0) {
      for (const faceObj of faceObjects) {
        if (faceObj.instance) {
          this.setObjectTransparency(faceObj.instance, opacity);
          objectsUpdated++;
        }
      }
    }

    // Find FaceMesh behaviours and update their materials
    const allBehaviours = findObjectsOfType(Behaviour);
    for (const behaviour of allBehaviours) {
      const name = behaviour.constructor.name;
      if (name.includes("FaceMesh") || name.includes("FaceFilter")) {
        const faceMesh = behaviour as any;

        // Update the mesh object
        if (faceMesh.mesh) {
          this.setObjectTransparency(faceMesh.mesh, opacity);
          objectsUpdated++;
        }

        // Update materials directly
        if (faceMesh.material) {
          this.setShaderMaterialOpacity(faceMesh.material, opacity);
        }
        if (faceMesh._material) {
          this.setShaderMaterialOpacity(faceMesh._material, opacity);
        }

        // Update gameObject if it exists
        if (faceMesh.gameObject) {
          this.setObjectTransparency(faceMesh.gameObject, opacity);
        }
      }
    }

    if (opacity < 1 && objectsUpdated > 0) {
      console.log(
        `Filter opacity set to ${(opacity * 100).toFixed(
          0
        )}% on ${objectsUpdated} objects`
      );
    }
  }

  private setShaderMaterialOpacity(material: any, opacity: number) {
    if (!material) return;

    // For ShaderMaterials with custom uniforms
    if (material.uniforms) {
      // Check if material already has an opacity-like uniform
      if (material.uniforms.opacity !== undefined) {
        material.uniforms.opacity.value = opacity;
      }
      if (material.uniforms.uOpacity !== undefined) {
        material.uniforms.uOpacity.value = opacity;
      }

      // If shader needs patching (has fragmentShader)
      if (material.fragmentShader && !this.patchedMaterials.has(material)) {
        this.patchedMaterials.add(material);

        // Add uOpacity uniform if not present
        if (!material.uniforms.uOpacity) {
          material.uniforms.uOpacity = { value: opacity };
        }

        // Patch shader if it uses gl_FragColor
        if (
          !material.fragmentShader.includes("uOpacity") &&
          material.fragmentShader.includes("gl_FragColor")
        ) {
          material.fragmentShader =
            "uniform float uOpacity;\n" + material.fragmentShader;
          material.fragmentShader = material.fragmentShader.replace(
            /gl_FragColor\s*=\s*([^;]+);/g,
            "gl_FragColor = $1; gl_FragColor.a *= uOpacity;"
          );
          material.needsUpdate = true;
        }
      }

      if (material.uniforms.uOpacity) {
        material.uniforms.uOpacity.value = opacity;
      }
      material.uniformsNeedUpdate = true;
    }

    // Standard material properties
    material.transparent = true;
    if (material.opacity !== undefined) {
      material.opacity = opacity;
    }
    material.needsUpdate = true;
  }

  private setMaterialTransparency(material: any, opacity: number) {
    if (!material) return;
    if (material.fragmentShader) {
      this.setShaderMaterialOpacity(material, opacity);
      return;
    }
    material.transparent = true;
    material.opacity = opacity;
    material.needsUpdate = true;
    if (material.alphaTest !== undefined) material.alphaTest = 0;
  }

  private setObjectTransparency(object: any, opacity: number) {
    object.traverse?.((child: any) => {
      if (child.material) {
        const materials = Array.isArray(child.material)
          ? child.material
          : [child.material];
        for (const mat of materials) {
          this.setMaterialTransparency(mat, opacity);
        }
      }
    });
  }

  private onNextFilter() {
    this.trackingManager?.selectNextFilter();
  }

  private onPreviousFilter() {
    this.trackingManager?.selectPreviousFilter();
  }
}
