<template>
  <div>
    <h1>Login</h1>
    
    <!-- User Info Display (if already logged in) -->
    <div v-if="isAuthenticated" style="margin-bottom: 1rem; padding: 1rem; background-color: #e9ecef; border-radius: 4px;">
      <h3>Already Logged In</h3>
      <p><strong>User:</strong> {{ currentUser.role }}</p>
      <p><strong>Email:</strong> {{ currentUser.email }}</p>
      <button @click="handleLogout" style="padding: 0.5rem 1rem; background-color: #dc3545; color: white; border: none; border-radius: 4px; cursor: pointer; margin-right: 0.5rem;">
        🚪 Logout
      </button>
      <router-link to="/dashboard">
        <button style="padding: 0.5rem 1rem; background-color: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer;">
          Go to Dashboard
        </button>
      </router-link>
    </div>
    
    <!-- Login Form (only show if not authenticated) -->
    <form v-else @submit.prevent="handleLogin">
      <input v-model="email" type="email" placeholder="Email" required />
      <input
        v-model="password"
        type="password"
        placeholder="Password"
        required
      />
      <button type="submit">Login</button>
    </form>
    
    <p v-if="error">{{ error }}</p>
  </div>
</template>

<script setup>
import { ref, computed } from "vue";
import { useRouter } from "vue-router";
import { useAuthStore } from "@/stores/useAuthStore";
import { authHandler } from "@/services/authHandler";

const email = ref("");
const password = ref("");
const error = ref("");
const router = useRouter();
const auth = useAuthStore();

// Computed properties for user state
const isAuthenticated = computed(() => {
  return auth.currentUser || auth.simulate;
});

const currentUser = computed(() => {
  return auth.currentUser || auth.simulate;
});

const handleLogout = () => {
  console.log("[LOGIN] Logging out user");
  auth.logout();
  router.push("/log-in");
};

async function handleLogin() {
  try {
    console.log("[LOGIN] Attempting login with:", email.value);
    
    // Clear any previous errors
    error.value = "";
    
    const { idToken, accessToken, refreshToken } = await authHandler.login(
      email.value,
      password.value
    );

    console.log("[LOGIN] Login successful, setting tokens...");
    
    // Store tokens
    localStorage.setItem("idToken", idToken);
    localStorage.setItem("accessToken", accessToken);
    localStorage.setItem("refreshToken", refreshToken);
    
    // Decode and set user
    const success = auth.setTokenAndDecode(idToken);
    
    if (!success) {
      throw new Error("Failed to decode authentication token");
    }
    
    // Start token refresh loop
    auth.startTokenRefreshLoop();
    
    // Get the current user (either from token or simulation)
    const user = auth.currentUser || auth.simulate;
    
    if (!user) {
      throw new Error("User object not created after login");
    }
    
    console.log("[LOGIN] User authenticated successfully:", {
      role: user.role,
      onboardingPassed: user.onboardingPassed,
      kycPassed: user.kycPassed
    });
    
    // Determine redirect based on user state
    if (!user.onboardingPassed) {
      console.log("[LOGIN] User needs onboarding, redirecting to /sign-up/onboarding");
      router.push("/sign-up/onboarding");
    } else if (
      user.role === "creator" &&
      !user.kycPassed
    ) {
      console.log("[LOGIN] Creator needs KYC, redirecting to /sign-up/onboarding/kyc");
      router.push("/sign-up/onboarding/kyc");
    } else {
      console.log("[LOGIN] User complete, redirecting to /dashboard");
      router.push("/dashboard");
    }
    
  } catch (err) {
    console.error("[LOGIN] Login failed:", err);
    error.value = "Login failed: " + (err.message || "Unknown error");
    
    // Clear any invalid tokens on error
    localStorage.removeItem("idToken");
    localStorage.removeItem("accessToken");
    localStorage.removeItem("refreshToken");
  }
}
</script>

<script>
export const assets = {
  critical: ["/css/auth.css"],
  high: [],
  normal: ["/images/auth-bg.jpg"],
};
</script>
