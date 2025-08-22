import { useAuthStore } from "@/stores/useAuthStore";
import routesJson from "@/router/routeConfig.json";

// Normalize path (remove trailing slash, strip query/hash)
function normalize(path) {
  return path.replace(/\/+$/, "").split("?")[0].split("#")[0] || "/";
}

function getRouteBySlug(path) {
  const cleanPath = normalize(path);
  return routesJson.find(
    (route) =>
      normalize(route.slug) === cleanPath ||
      (route.dynamicRoute &&
        route.slug.includes("/:") &&
        cleanPath.match(new RegExp(route.slug.replace(/:[^/]+/g, "[^/]+"))))
  );
}

function getParentRouteDeps(path) {
  const segments = normalize(path).split("/");
  const parents = [];
  while (segments.length > 1) {
    segments.pop();
    const parentPath = segments.join("/") || "/";
    const parent = getRouteBySlug(parentPath);
    if (parent?.inheritConfigFromParent) parents.push(parent);
  }
  return parents.reverse();
}

function validateUserDependencies(user, dependencies, role) {
  const results = [];
  
  // Check role-specific dependencies
  if (dependencies.roles && dependencies.roles[role]) {
    const roleDeps = dependencies.roles[role];
    for (const [key, config] of Object.entries(roleDeps)) {
      const hasDependency = user?.[key] === true || user?.[key] === "true";
      const isRequired = config.required === true;
      
      results.push({
        key,
        required: isRequired,
        satisfied: hasDependency,
        fallback: config.fallbackSlug,
        type: 'role-specific'
      });
      
      if (isRequired && !hasDependency) {
        console.log(`[DEPENDENCY] Role "${role}" missing required dependency "${key}"`);
        return { valid: false, missing: key, fallback: config.fallbackSlug, results };
      }
    }
  }
  
  // Check general dependencies
  for (const [key, config] of Object.entries(dependencies)) {
    if (key === 'roles') continue; // Skip role-specific deps
    
    const hasDependency = user?.[key] === true || user?.[key] === "true";
    const isRequired = config.required === true;
    
    results.push({
      key,
      required: isRequired,
      satisfied: hasDependency,
      fallback: config.fallbackSlug,
      type: 'general'
    });
    
    if (isRequired && !hasDependency) {
      console.log(`[DEPENDENCY] Missing required dependency "${key}"`);
      return { valid: false, missing: key, fallback: config.fallbackSlug, results };
    }
  }
  
  return { valid: true, results };
}

export default function routeGuard(to, from, next) {
  const startTime = performance.now();
  const auth = useAuthStore();
  
  console.log(`\n🔒 [ROUTE GUARD] Starting navigation guard for "${to.path}"`);
  console.log(`[ROUTE GUARD] From: "${from.path}" | To: "${to.path}"`);
  console.log(`[ROUTE GUARD] Timestamp: ${new Date().toISOString()}`);
  
  // --- 1. Session Hydration Check ---
  console.log(`[ROUTE GUARD] Checking session hydration status...`);
  if (!auth.currentUser && !auth.simulate) {
    console.log(`[ROUTE GUARD] No user session found, checking for stored tokens...`);
    const storedToken = localStorage.getItem("idToken");
    if (storedToken) {
      console.log(`[ROUTE GUARD] Found stored token, attempting to hydrate session...`);
      try {
        auth.refreshFromStorage();
        console.log(`[ROUTE GUARD] Session hydrated from storage successfully`);
      } catch (error) {
        console.error(`[ROUTE GUARD] Failed to hydrate session:`, error);
        localStorage.removeItem("idToken");
        console.log(`[ROUTE GUARD] Cleared invalid stored token`);
      }
    } else {
      console.log(`[ROUTE GUARD] No stored tokens found`);
    }
  }
  
  const user = auth.simulate || auth.currentUser;
  console.log(`[ROUTE GUARD] Current user state:`, user ? {
    role: user.role,
    onboardingPassed: user.onboardingPassed,
    kycPassed: user.kycPassed,
    hasToken: !!user.raw,
    email: user.email
  } : 'No user');
  
  // --- 2. Route Configuration Lookup ---
  console.log(`[ROUTE GUARD] Looking up route configuration...`);
  const route = getRouteBySlug(to.path);
  
  if (!route) {
    console.log(`[ROUTE GUARD] ❌ Route not found in configuration, redirecting to 404`);
    console.log(`[ROUTE GUARD] Available routes: ${routesJson.map(r => r.slug).join(', ')}`);
    return next("/404");
  }
  
  console.log(`[ROUTE GUARD] Route found:`, {
    slug: route.slug,
    section: route.section,
    requiresAuth: route.requiresAuth,
    supportedRoles: route.supportedRoles,
    hasDependencies: !!route.dependencies,
    redirect: route.redirect,
    redirectIfNotAuth: route.redirectIfNotAuth,
    redirectIfLoggedIn: route.redirectIfLoggedIn
  });
  
  // --- 3. Handle Redirects First ---
  if (route.redirect) {
    console.log(`[ROUTE GUARD] 🔄 Route has redirect configured: "${route.redirect}"`);
    console.log(`[ROUTE GUARD] Redirecting to: ${route.redirect}`);
    return next(route.redirect);
  }
  
  // --- 4. Dashboard Protection Check (Enhanced) ---
  if (to.path.startsWith('/dashboard')) {
    console.log(`[ROUTE GUARD] 🛡️ Dashboard route detected: "${to.path}"`);
    
    if (!user) {
      console.log(`[ROUTE GUARD] ❌ Dashboard access denied: No user logged in`);
      console.log(`[ROUTE GUARD] Redirecting to login page`);
      return next("/log-in");
    }
    
    console.log(`[ROUTE GUARD] ✅ Dashboard access granted for user: ${user.role}`);
  }
  
  // --- 5. Token Expiration Check ---
  if (user?.raw?.exp) {
    const now = Math.floor(Date.now() / 1000);
    const expiresIn = user.raw.exp - now;
    
    console.log(`[ROUTE GUARD] Token expiration check: expires in ${expiresIn}s`);
    
    if (expiresIn <= 0) {
      console.log(`[ROUTE GUARD] ❌ Token expired, logging out and redirecting to login`);
      auth.logout();
      return next("/log-in");
    } else if (expiresIn < 300) { // 5 minutes
      console.log(`[ROUTE GUARD] ⚠️ Token expires soon (${expiresIn}s), consider refresh`);
    }
  } else {
    console.log(`[ROUTE GUARD] No token expiration data available`);
  }
  
  // --- 6. Authentication Requirements Check ---
  console.log(`[ROUTE GUARD] Checking authentication requirements...`);
  
  if (route.requiresAuth && !user) {
    console.log(`[ROUTE GUARD] ❌ Route requires authentication but no user found`);
    const fallback = route.redirectIfNotAuth || "/log-in";
    console.log(`[ROUTE GUARD] Redirecting to: ${fallback}`);
    return next(fallback);
  }
  
  if (route.redirectIfLoggedIn && user) {
    console.log(`[ROUTE GUARD] ❌ User is logged in but route redirects logged-in users`);
    console.log(`[ROUTE GUARD] Redirecting to: ${route.redirectIfLoggedIn}`);
    return next(route.redirectIfLoggedIn);
  }
  
  console.log(`[ROUTE GUARD] ✅ Authentication requirements satisfied`);
  
  // --- 7. Role-Based Access Control ---
  console.log(`[ROUTE GUARD] Checking role-based access control...`);
  
  if (route.supportedRoles && route.supportedRoles.length > 0) {
    const userRole = user?.role || "guest";
    const isAllowed = route.supportedRoles.includes("any") || 
                     route.supportedRoles.includes("all") || 
                     route.supportedRoles.includes(userRole);
    
    console.log(`[ROUTE GUARD] Role check: user="${userRole}", allowed="${route.supportedRoles}", result="${isAllowed}"`);
    
    if (!isAllowed) {
      console.log(`[ROUTE GUARD] ❌ User role "${userRole}" not allowed for this route`);
      console.log(`[ROUTE GUARD] Redirecting to dashboard as fallback`);
      return next("/dashboard");
    }
  }
  
  console.log(`[ROUTE GUARD] ✅ Role-based access control passed`);
  
  // --- 8. Dependency Validation ---
  console.log(`[ROUTE GUARD] Checking route dependencies...`);
  
  // Get all dependencies (current route + parent routes)
  const parentDeps = getParentRouteDeps(to.path);
  const allDeps = [...parentDeps, route];
  
  console.log(`[ROUTE GUARD] Found ${allDeps.length} routes with dependencies to check`);
  
  for (let i = 0; i < allDeps.length; i++) {
    const currentRoute = allDeps[i];
    const isParent = i < allDeps.length - 1;
    
    if (!currentRoute.dependencies) {
      console.log(`[ROUTE GUARD] Route "${currentRoute.slug}" has no dependencies`);
      continue;
    }
    
    console.log(`[ROUTE GUARD] Checking dependencies for ${isParent ? 'parent' : 'current'} route "${currentRoute.slug}"`);
    
    const dependencyResult = validateUserDependencies(user, currentRoute.dependencies, user?.role);
    
    if (!dependencyResult.valid) {
      console.log(`[ROUTE GUARD] ❌ Dependency validation failed for "${currentRoute.slug}"`);
      console.log(`[ROUTE GUARD] Missing dependency: "${dependencyResult.missing}"`);
      console.log(`[ROUTE GUARD] Redirecting to fallback: ${dependencyResult.fallback}`);
      return next(dependencyResult.fallback);
    }
    
    console.log(`[ROUTE GUARD] ✅ Dependencies satisfied for "${currentRoute.slug}"`);
    
    // Log dependency details
    if (dependencyResult.results && dependencyResult.results.length > 0) {
      dependencyResult.results.forEach(dep => {
        console.log(`[ROUTE GUARD]   - ${dep.key}: ${dep.required ? 'required' : 'optional'} = ${dep.satisfied ? '✅' : '❌'}`);
      });
    }
  }
  
  console.log(`[ROUTE GUARD] ✅ All dependencies validated successfully`);
  
  // --- 9. Navigation Decision ---
  const duration = (performance.now() - startTime).toFixed(2);
  console.log(`[ROUTE GUARD] ✅ Navigation allowed to "${to.path}" (${duration}ms)`);
  console.log(`[ROUTE GUARD] Route configuration:`, {
    section: route.section,
    componentPath: route.componentPath || 'dynamic',
    preLoadSections: route.preLoadSections || []
  });
  console.log(`[ROUTE GUARD] 🔓 Access granted - proceeding to route`);
  
  next();
}
