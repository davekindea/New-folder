import { defineStore } from "pinia";
import { jwtDecode } from "jwt-decode";
import { authHandler } from "@/services/authHandler";

export const useAuthStore = defineStore("auth", {
  state: () => ({
    idToken: null,
    currentUser: null,
    simulate: null,
    onboardingPassed: false, // Local persisted state for onboarding
    _refreshInterval: null,
  }),

  actions: {
    setTokenAndDecode(idToken) {
      try {
        // Validate token format before decoding
        if (!idToken || typeof idToken !== 'string') {
          console.warn("[AUTH] Invalid token format, clearing token");
          this.clearToken();
          return false;
        }

        // Check if token has the basic JWT structure (3 parts separated by dots)
        const tokenParts = idToken.split('.');
        if (tokenParts.length !== 3) {
          console.warn("[AUTH] Token missing parts, clearing invalid token");
          this.clearToken();
          return false;
        }

        this.idToken = idToken;
        
        // Check if this is a mock token
        if (idToken.startsWith('mock_header.')) {
          console.log("[AUTH] Detected mock token, using mock decoding");
          try {
            // Extract payload from mock token
            const payloadPart = tokenParts[1];
            const decoded = JSON.parse(atob(payloadPart));
            
            this.currentUser = {
              email: decoded.email || 'unknown@example.com',
              role: decoded["custom:role"] || 'guest',
              kycPassed: decoded["custom:kyc"] === "true" || false,
              onboardingPassed: decoded["custom:onboarding"] === "true" || false,
              raw: decoded,
            };
            
            console.log("[AUTH] Mock token decoded successfully:", {
              email: this.currentUser.email,
              role: this.currentUser.role,
              kycPassed: this.currentUser.kycPassed,
              onboardingPassed: this.currentUser.onboardingPassed
            });
            
            return true;
          } catch (mockError) {
            console.error("[AUTH] Error decoding mock token:", mockError);
            this.clearToken();
            return false;
          }
        } else {
          // Real JWT token - use jwt-decode
          const decoded = jwtDecode(idToken);
          
          // Validate decoded token has required fields
          if (!decoded || typeof decoded !== 'object') {
            console.warn("[AUTH] Failed to decode token, clearing invalid token");
            this.clearToken();
            return false;
          }

          this.currentUser = {
            email: decoded.email || 'unknown@example.com',
            role: decoded["custom:role"] || 'guest',
            kycPassed: decoded["custom:kyc"] === "true" || false,
            onboardingPassed: this.onboardingPassed, // From local state
            raw: decoded,
          };
          
          console.log("[AUTH] JWT token decoded successfully:", {
            email: this.currentUser.email,
            role: this.currentUser.role,
            kycPassed: this.currentUser.kycPassed,
            onboardingPassed: this.currentUser.onboardingPassed
          });
          
          return true;
        }
      } catch (error) {
        console.error("[AUTH] Error decoding token:", error);
        this.clearToken();
        return false;
      }
    },

    clearToken() {
      this.idToken = null;
      this.currentUser = null;
      localStorage.removeItem("idToken");
      localStorage.removeItem("accessToken");
      localStorage.removeItem("refreshToken");
      console.log("[AUTH] Token cleared");
    },

    refreshFromStorage() {
      try {
        const token = localStorage.getItem("idToken");
        if (token) {
          console.log("[AUTH] Attempting to refresh from stored token...");
          const success = this.setTokenAndDecode(token);
          if (success) {
            console.log("[AUTH] Successfully refreshed from stored token");
          } else {
            console.log("[AUTH] Failed to refresh from stored token, cleared");
          }
        } else {
          console.log("[AUTH] No stored token found");
        }
      } catch (error) {
        console.error("[AUTH] Error refreshing from storage:", error);
        this.clearToken();
      }
    },

    simulateRole(role, overrides = {}) {
      console.log(`[AUTH] Simulating role: ${role}`, overrides);
      
      // Clear any existing token when simulating
      this.clearToken();
      
      // Create a mock user object for simulation
      this.simulate = { 
        role, 
        email: overrides.email || `test-${role}@example.com`,
        onboardingPassed: overrides.onboardingPassed || false,
        kycPassed: overrides.kycPassed || false,
        raw: {
          exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour from now
          email: overrides.email || `test-${role}@example.com`,
          "custom:role": role,
          "custom:kyc": (overrides.kycPassed || false).toString(),
          "custom:onboarding": (overrides.onboardingPassed || false).toString()
        }
      };
      
      console.log(`[AUTH] Role simulation active:`, this.simulate);
    },

    updateUserAttributesLocally(updates) {
      if (updates.onboardingPassed !== undefined) {
        this.onboardingPassed = updates.onboardingPassed;
      }
      if (this.currentUser) {
        this.currentUser = { ...this.currentUser, ...updates };
      }
      if (this.simulate) {
        this.simulate = { ...this.simulate, ...updates };
      }
    },

    logout() {
      console.log("[AUTH] Logging out user");
      authHandler.logout(); // Ensure handler logout is called
      this.clearToken();
      this.simulate = null;
      this.$reset();
    },

    startTokenRefreshLoop() {
      clearInterval(this._refreshInterval);
      this._refreshInterval = setInterval(async () => {
        const user = this.simulate || this.currentUser;
        const exp = user?.raw?.exp;
        if (!exp) return;
        
        const expiresIn = exp * 1000 - Date.now();
        if (expiresIn < 5 * 60 * 1000) {
          try {
            if (this.simulate) {
              // For simulated users, just extend the expiration
              if (this.simulate.raw) {
                this.simulate.raw.exp = Math.floor(Date.now() / 1000) + 3600;
                console.log("[AUTH] Extended simulation token expiration");
              }
            } else {
              const { idToken } = await authHandler.restoreSession();
              this.setTokenAndDecode(idToken);
            }
          } catch (err) {
            console.error("[AUTH] Token refresh failed:", err);
            this.logout();
          }
        }
      }, 60 * 1000);
    },
  },

  persist: true,
});
