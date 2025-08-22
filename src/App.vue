<script setup>
import { useAuthStore } from "@/stores/useAuthStore";
import { useRouter } from "vue-router";

const auth = useAuthStore();
const router = useRouter();

// Simulate a Creator user for testing fallbacks
// auth.simulateRole("creator", { onboardingPassed: true, kycPassed: true});

const handleLogout = () => {
  console.log("[APP] Logging out user");
  auth.logout();
  router.push("/log-in");
};

const isAuthenticated = () => {
  return auth.currentUser || auth.simulate;
};
</script>

<template>
  <!-- Navigation Bar with Buttons -->
  <nav
    style="padding: 1rem; background-color: #f0f0f0; display: flex; gap: 1rem; align-items: center; justify-content: space-between"
  >
    <!-- Left side - Navigation Links -->
    <div style="display: flex; gap: 1rem; align-items: center;">
      <router-link to="/sign-up">
        <button
          style="
            padding: 0.5rem 1rem;
            background-color: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          "
        >
          Sign Up
        </button>
      </router-link>
      <router-link to="/log-in">
        <button
          style="
            padding: 0.5rem 1rem;
            background-color: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          "
        >
          Log In
        </button>
      </router-link>
      <router-link to="/dashboard">
        <button
          style="
            padding: 0.5rem 1rem;
            background-color: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          "
        >
          Dashboard
        </button>
      </router-link>
      <router-link to="/discover">
        <button
          style="
            padding: 0.5rem 1rem;
            background-color: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          "
        >
          Discover
        </button>
      </router-link>
      <router-link to="/shop">
        <button
          style="
            padding: 0.5rem 1rem;
            background-color: #007bff;
            color: white;
            border: none;
            border-radius: 4px;
            cursor: pointer;
          "
        >
          Shop
        </button>
      </router-link>
    </div>

    <!-- Right side - User Actions -->
    <div style="display: flex; gap: 1rem; align-items: center;">


      <!-- Logout Button (only show when authenticated) -->
      <button
        v-if="isAuthenticated()"
        @click="handleLogout"
        style="
          padding: 0.5rem 1rem;
          background-color: #dc3545;
          color: white;
          border: none;
          border-radius: 4px;
          cursor: pointer;
        "
      >
        🚪 Logout
      </button>

      <!-- User Info Display -->
      <div v-if="isAuthenticated()" style="padding: 0.5rem; background-color: #e9ecef; border-radius: 4px; font-size: 0.9rem;">
        <strong>User:</strong> {{ (auth.currentUser || auth.simulate)?.role || 'Unknown' }}
        <br>
        <small>{{ (auth.currentUser || auth.simulate)?.email || 'No email' }}</small>
      </div>
    </div>
  </nav>

  <!-- Main content -->
  <router-view />
</template>

<style scoped>
nav {
  display: flex;
  justify-content: space-between;
  flex-wrap: wrap;
  align-items: center;
}

button:hover {
  background-color: #0056b3;
}

button[style*="background-color: #dc3545"]:hover {
  background-color: #c82333 !important;
}

button[style*="background-color: #28a745"]:hover {
  background-color: #218838 !important;
}
</style>
