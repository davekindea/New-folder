import { createRouter, createWebHistory } from "vue-router";
import routesJson from "@/router/routeConfig.json";
import { lazy } from "@/utils/lazy";
import { installSectionActivationGuard } from "./guards/sectionActivationGuard";
import routeGuard from "./routeGuard";
import { useAuthStore } from "@/stores/useAuthStore";

// Cache resolved components to avoid repeated imports
const componentCache = new Map();

function toRouteRecord(r) {
  const rec = {
    path: r.slug,
    meta: r,
  };
  if (r.redirect) {
    rec.redirect = r.redirect;
  } else if (r.customComponentPath) {
    rec.component = async () => {
      const auth = useAuthStore();
      const role = auth.simulate?.role || auth.currentUser?.role || "default";
      const compPath = r.customComponentPath[role]?.componentPath;
      const cacheKey = `${r.slug}:${role}`;
      if (componentCache.has(cacheKey)) {
        return componentCache.get(cacheKey);
      }
      if (!r._cachedCompPath) {
        r._cachedCompPath = compPath || "@/components/NotFound.vue";
      }
      const component = compPath
        ? await lazy(compPath)()
        : await import("@/components/NotFound.vue");
      componentCache.set(cacheKey, component);
      return component;
    };
  } else {
    rec.component = async () => {
      const cacheKey = r.slug;
      if (componentCache.has(cacheKey)) {
        return componentCache.get(cacheKey);
      }
      const component = r.componentPath
        ? await lazy(r.componentPath)()
        : await import("@/components/NotFound.vue");
      componentCache.set(cacheKey, component);
      return component;
    };
  }
  return rec;
}

const routeRecords = routesJson.map(toRouteRecord);
const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: routeRecords,
});

// Install the comprehensive routing guard FIRST (handles all routing decisions)
router.beforeEach(routeGuard);

// Install section activation guard SECOND (handles performance optimization)
installSectionActivationGuard(router);

export default router;