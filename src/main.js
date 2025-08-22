import { createApp } from "vue";
import { createPinia } from "pinia";
import piniaPluginPersistedstate from "pinia-plugin-persistedstate";
import App from "./App.vue";
import router from "./router";
import { useAuthStore } from "@/stores/useAuthStore";
import { authHandler } from "@/services/authHandler";
import { useSectionsStore } from "./stores/sectionStore";

const app = createApp(App);

const pinia = createPinia();
pinia.use(piniaPluginPersistedstate);
app.use(pinia);

// Clean up any existing invalid tokens on startup
function cleanupInvalidTokens() {
  try {
    const idToken = localStorage.getItem("idToken");
    if (idToken) {
      // Check if token has valid JWT structure
      const tokenParts = idToken.split('.');
      if (tokenParts.length !== 3) {
        console.log("[MAIN] Cleaning up invalid stored token");
        localStorage.removeItem("idToken");
        localStorage.removeItem("accessToken");
        localStorage.removeItem("refreshToken");
      }
    }
  } catch (error) {
    console.warn("[MAIN] Error during token cleanup:", error);
  }
}

// Run cleanup before initializing stores
cleanupInvalidTokens();

const auth = useAuthStore();
const sectionsStore = useSectionsStore();

console.log("[MAIN] Initializing application...");

// Safely refresh from storage with error handling
try {
  auth.refreshFromStorage();
  console.log("[MAIN] Session refresh completed");
} catch (error) {
  console.warn("[MAIN] Session refresh failed, continuing without stored session:", error);
}

sectionsStore.hydrate();

// Wait for router to be ready before restoring session
router.isReady().then(() => {
  const publicRoutes = [
    "/log-in",
    "/sign-up",
    "/lost-password",
    "/reset-password",
    "/confirm-email",
    "/",
  ];
  
  // Check if we're on a public route first
  if (publicRoutes.includes(router.currentRoute.value.path)) {
    console.log(
      "[MAIN] On public route, skipping session restoration:",
      router.currentRoute.value.path
    );
    return;
  }

  // Only try to restore session if Cognito is configured
  const hasCognitoConfig = import.meta.env.VITE_COGNITO_USER_POOL_ID && import.meta.env.VITE_COGNITO_CLIENT_ID;
  
  if (!hasCognitoConfig) {
    console.log("[MAIN] Cognito not configured, skipping session restoration");
    return;
  }

  // Try to restore session, but don't crash if it fails
  authHandler
    .restoreSession()
    .then(({ idToken, accessToken, refreshToken }) => {
      console.log("[MAIN] Session restored, setting token");
      localStorage.setItem("idToken", idToken);
      localStorage.setItem("accessToken", accessToken);
      localStorage.setItem("refreshToken", refreshToken);
      const success = auth.setTokenAndDecode(idToken);
      if (success) {
        auth.startTokenRefreshLoop();
      } else {
        console.warn("[MAIN] Failed to decode restored token");
      }
    })
    .catch((err) => {
      console.log("[MAIN] Session restoration failed:", err.message || err);
      // Don't logout or redirect on public routes
      if (!publicRoutes.includes(router.currentRoute.value.path)) {
        auth.logout();
        router.push("/log-in");
      }
    });
});

app.use(router).mount("#app");
