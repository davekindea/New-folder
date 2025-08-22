// router/guard/sectionActivationGuard.js
import { lazy } from "@/utils/lazy";
import { preloadAsset, preloadAssets } from "@/utils/sectionActivator";
import { useAuthStore } from "@/stores/useAuthStore";
import { useSectionsStore } from "@/stores/sectionStore";
import routesJson from "@/router/routeConfig.json";

function toFriendlyName(key) {
  return key
    .replace(/-/g, " ")
    .split(" ")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

function getCompPath(route, role) {
  return (
    route.customComponentPath?.[role]?.componentPath || route.componentPath
  );
}

function getEntryForSection(section, role) {
  const sectionRoutes = routesJson.filter(
    (r) => r.section === section && !r.redirect
  );
  console.log(
    `[SECTION] Found ${sectionRoutes.length} routes for section "${section}"`
  );
  let entryRoute =
    sectionRoutes.find((r) => !r.inheritConfigFromParent) || sectionRoutes[0];
  if (!entryRoute) {
    return null;
  }
  return getCompPath(entryRoute, role);
}

export function installSectionActivationGuard(router) {
  async function preloadSection(section, role, apply = false) {
    console.log(`➡️ [SECTION] Preloading section "${section}" (apply=${apply})`);
    const startTime = performance.now();
    const sectionRoutes = routesJson.filter(
      (r) => r.section === section && !r.redirect
    );
    console.log(
      `[SECTION] Found ${
        sectionRoutes.length
      } routes to preload in section "${section}": ${sectionRoutes
        .map((r) => r.slug)
        .join(", ")}`
    );
    const allAssets = new Set();
    const componentPromises = sectionRoutes.map(async (route) => {
      const compPath = getCompPath(route, role);
      if (!compPath) {
        console.warn(
          `[SECTION] No component path for route "${route.slug}" in section "${section}"`
        );
        return;
      }
      try {
        const mod = await lazy(compPath)();
        const assets = normalizeAssets(mod);
        [...assets.critical, ...assets.high, ...assets.normal].forEach((url) =>
          allAssets.add(url)
        );
      } catch (err) {
        console.error(
          `[SECTION] Failed to load component for "${route.slug}"`,
          err
        );
      }
    });
    await Promise.all(componentPromises);
    const assetList = [...allAssets];
    console.log(
      `[SECTION] Total unique assets for section "${section}": ${
        assetList.length
      } [${assetList.join(", ")}]`
    );
    await preloadAssets(assetList, apply);
    const duration = performance.now() - startTime;
    console.log(
      `✅ [SECTION] Preloaded section "${section}" in ${duration.toFixed(2)}ms`
    );
  }

  // This guard runs AFTER the main route guard, so routing decisions are already made
  router.beforeEach(async (to, from, next) => {
    const section = to.meta?.section;
    const slug = to.meta?.slug;
    
    if (!section) {
      console.log(`[SECTION] No section defined for route "${to.path}"`);
      return next();
    }
    
    console.log(`[SECTION] Processing section "${section}" for route "${to.path}"`);
    
    const authStore = useAuthStore();
    const user = authStore.simulate || authStore.currentUser;
    
    // Skip preloading for protected sections without user (let route guard handle this)
    if (section === "dashboard" && !user) {
      console.log(
        `[SECTION] Skipping preload for protected section "${section}" without user`
      );
      return next();
    }
    
    const role = user?.role || "creator";
    console.log(`[SECTION] User role for section preloading: "${role}"`);
    
    const compPath = getCompPath(to.meta, role);
    if (!compPath) {
      console.log(
        `[SECTION] No component path for "${to.path}", redirecting to /404`
      );
      return next("/404");
    }
    
    let compModule;
    try {
      console.log(`[SECTION] Loading component for "${slug}": ${compPath}`);
      compModule = await lazy(compPath)();
      console.log(`[SECTION] Component loaded successfully for "${slug}"`);
    } catch (e) {
      console.error(`[SECTION] Failed to load component for "${slug}"`, e);
      return next("/404");
    }
    
    const assets = compModule.assets || { critical: [], high: [], normal: [] };
    const allAssets = [
      ...new Set([...assets.critical, ...assets.high, ...assets.normal]),
    ];
    
    console.log(`[SECTION] Assets for "${slug}": ${allAssets.length} total`);
    to.meta._assetPromise = preloadAssets(allAssets, true);
    
    next();
  });

  router.afterEach(async (to) => {
    const section = to.meta?.section;
    const slug = to.meta?.slug;
    
    if (!section) return;
    
    console.log(`\n🔄 [SECTION] Starting section activation for "${section}" (route "${to.path}")`);
    const routingStartTime = performance.now();
    
    // Wait for full page load
    const fullLoad = new Promise((resolve) => {
      if (document.readyState === "complete") {
        console.log(`[SECTION] Document already fully loaded for "${toFriendlyName(slug)}"`);
        resolve();
      } else {
        window.addEventListener(
          "load",
          () => {
            console.log(`[SECTION] Document fully loaded for "${toFriendlyName(slug)}"`);
            resolve();
          },
          { once: true }
        );
      }
    });
    
    console.log(`✅ [SECTION] Step 1: Waiting for full page load for "${toFriendlyName(slug)}"`);
    await fullLoad;
    console.log(`✅ [SECTION] Step 1: Full page load complete for "${toFriendlyName(slug)}"`);
    
    // Wait for current assets to be applied
    console.log(`✅ [SECTION] Step 2: Waiting for current assets to be applied for "${toFriendlyName(slug)}"`);
    await to.meta._assetPromise;
    console.log(`✅ [SECTION] Step 2: All current assets applied for "${toFriendlyName(slug)}"`);
    
    const authStore = useAuthStore();
    const user = authStore.simulate || authStore.currentUser;
    const role = user?.role || "creator";
    const sectionsStore = useSectionsStore();
    
    // Activate current section
    console.log(`➡️ [SECTION] Step 3: Activating current section "${toFriendlyName(section)}"`);
    await sectionsStore.activateSection(section, () =>
      preloadSection(section, role, false)
    );
    
    // Preload additional sections as configured
    let preLoadSections = to.meta.preLoadSections || [];
    preLoadSections = [...new Set([...preLoadSections, "auth"])].filter(
      (s) => s !== section
    );
    
    if (preLoadSections.length > 0) {
      console.log(
        `➡️ [SECTION] Step 4: Preloading additional sections: ${preLoadSections
          .map(toFriendlyName)
          .join(", ")}`
      );
      
      for (const preSection of preLoadSections) {
        if (preSection === "dashboard" && !user) {
          console.log(`♻️ [SECTION] Skipping preload for "${toFriendlyName(preSection)}" (no user)`);
          continue;
        }
        
        console.log(`[SECTION] Preloading section "${toFriendlyName(preSection)}"`);
        await sectionsStore.activateSection(preSection, () =>
          preloadSection(preSection, role, false)
        );
      }
    } else {
      console.log(`♻️ [SECTION] No additional sections to preload`);
    }
    
    const totalDuration = (performance.now() - routingStartTime).toFixed(2);
    console.log(
      `✨ [SECTION] Section activation complete for "${toFriendlyName(slug)}" (total ${totalDuration}ms)`
    );
  });
}

function normalizeAssets(mod) {
  return mod.assets || { critical: [], high: [], normal: [] };
}