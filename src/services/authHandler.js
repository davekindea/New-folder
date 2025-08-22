import {
  CognitoUserPool,
  CognitoUser,
  AuthenticationDetails,
  CognitoUserAttribute
} from 'amazon-cognito-identity-js';

const poolData = {
  UserPoolId: import.meta.env.VITE_COGNITO_USER_POOL_ID,
  ClientId: import.meta.env.VITE_COGNITO_CLIENT_ID,
};

// Check if Cognito is properly configured
const isCognitoConfigured = poolData.UserPoolId && poolData.ClientId && 
                           poolData.UserPoolId !== 'us-east-1_placeholder' && 
                           poolData.ClientId !== 'placeholder_client_id';

if (!isCognitoConfigured) {
  console.warn('[AUTH] Cognito not properly configured. Using mock authentication for development.');
}

const userPool = isCognitoConfigured ? new CognitoUserPool(poolData) : null;

// Temporary storage for tokens to log after navigation
let pendingTokens = null;

export const authHandler = {
  async register(email, password, attributes = {}) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock registration for:', email);
      return Promise.resolve({ user: { username: email } });
    }
    
    const attributeList = Object.entries(attributes).map(([key, value]) =>
      new CognitoUserAttribute({ Name: key, Value: value })
    );
    return new Promise((resolve, reject) => {
      userPool.signUp(email, password, attributeList, null, (err, result) => {
        if (err) return reject(err);
        resolve(result);
      });
    });
  },

  async confirmSignUp(email, code) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock confirmation for:', email);
      return Promise.resolve('SUCCESS');
    }
    
    const user = new CognitoUser({ Username: email, Pool: userPool });
    return new Promise((resolve, reject) => {
      user.confirmRegistration(code, true, (err, result) => {
        if (err) return reject(err);
        resolve(result);
      });
    });
  },

  async login(email, password) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock login for:', email);
      
      // Create a proper mock JWT token structure
      const mockPayload = {
        email: email,
        "custom:role": "customer",
        "custom:kyc": "true",
        "custom:onboarding": "true",
        exp: Math.floor(Date.now() / 1000) + 3600, // 1 hour from now
        iat: Math.floor(Date.now() / 1000)
      };
      
      // Create a mock JWT token (header.payload.signature format)
      const mockIdToken = `mock_header.${btoa(JSON.stringify(mockPayload))}.mock_signature`;
      const mockAccessToken = `mock_header.${btoa(JSON.stringify({ ...mockPayload, scope: "access" }))}.mock_signature`;
      const mockRefreshToken = `mock_header.${btoa(JSON.stringify({ ...mockPayload, scope: "refresh" }))}.mock_signature`;
      
      const mockTokens = {
        idToken: mockIdToken,
        accessToken: mockAccessToken,
        refreshToken: mockRefreshToken
      };
      
      pendingTokens = mockTokens;
      console.log('[AUTH] Mock tokens created:', mockTokens);
      return Promise.resolve(mockTokens);
    }
    
    const user = new CognitoUser({ Username: email, Pool: userPool });
    const authDetails = new AuthenticationDetails({ Username: email, Password: password });
    return new Promise((resolve, reject) => {
      user.authenticateUser(authDetails, {
        onSuccess: (result) => {
          const idToken = result.getIdToken().getJwtToken();
          const accessToken = result.getAccessToken().getJwtToken();
          const refreshToken = result.getRefreshToken().getToken();
          // Store tokens for logging after navigation
          pendingTokens = { idToken, accessToken, refreshToken };
          // Update lastlogin with Unix timestamp as string (seconds since epoch)
          const formattedDate = Math.floor(new Date().getTime() / 1000).toString();
          user.updateAttributes([
            new CognitoUserAttribute({ Name: 'custom:lastlogin', Value: formattedDate })
          ], (err) => {
            if (err) {
              console.error('[AUTH] Failed to update lastlogin:', err);
              // Proceed with login despite error
            }
            resolve({ idToken, accessToken, refreshToken });
          });
        },
        onFailure: reject
      });
    });
  },

  // Method to retrieve and clear pending tokens
  getPendingTokens() {
    const tokens = pendingTokens;
    pendingTokens = null; // Clear after retrieval
    return tokens;
  },

  logout() {
    if (isCognitoConfigured && userPool) {
      const user = userPool.getCurrentUser();
      if (user) user.signOut();
    }
    localStorage.clear();
    pendingTokens = null;
  },

  async changePassword(currentPassword, newPassword) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock password change');
      return Promise.resolve('SUCCESS');
    }
    
    const user = userPool.getCurrentUser();
    if (!user) return Promise.reject('Not authenticated');
    return new Promise((resolve, reject) => {
      user.getSession((err) => {
        if (err) return reject(err);
        user.changePassword(currentPassword, newPassword, (err, result) => {
          if (err) return reject(err);
          resolve(result);
        });
      });
    });
  },

  async forgotPassword(email) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock forgot password for:', email);
      return Promise.resolve('SUCCESS');
    }
    
    const user = new CognitoUser({ Username: email, Pool: userPool });
    return new Promise((resolve, reject) => {
      user.forgotPassword({
        onSuccess: () => resolve('SUCCESS'),
        onFailure: reject
      });
    });
  },

  async confirmNewPassword(email, code, newPassword) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock confirm new password for:', email);
      return Promise.resolve('SUCCESS');
    }
    
    const user = new CognitoUser({ Username: email, Pool: userPool });
    return new Promise((resolve, reject) => {
      user.confirmPassword(code, newPassword, {
        onSuccess: () => resolve('SUCCESS'),
        onFailure: reject
      });
    });
  },

  updateProfileAttributes(attributes) {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock profile attribute update');
      return Promise.resolve('SUCCESS');
    }
    
    const user = userPool.getCurrentUser();
    if (!user) return Promise.reject('Not authenticated');

    return new Promise((resolve, reject) => {
      user.getSession((err, session) => {
        if (err || !session.isValid()) return reject(err || 'Invalid session');

        const attrList = Object.entries(attributes).map(
          ([key, value]) => new CognitoUserAttribute({ Name: key, Value: value })
        );

        user.updateAttributes(attrList, (err, result) => {
          if (err) return reject(err);
          resolve(result);
        });
      });
    });
  },

  async restoreSession() {
    if (!isCognitoConfigured) {
      console.log('[AUTH] Mock session restoration');
      return Promise.resolve({
        idToken: 'mock_id_token',
        accessToken: 'mock_access_token',
        refreshToken: 'mock_refresh_token'
      });
    }
    
    const user = userPool.getCurrentUser();
    if (!user) {
      return Promise.reject(new Error('No current user'));
    }
    
    return new Promise((resolve, reject) => {
      user.getSession((err, session) => {
        if (err || !session.isValid()) {
          return reject(new Error('Invalid session'));
        }
        const idToken = session.getIdToken().getJwtToken();
        const accessToken = session.getAccessToken().getJwtToken();
        const refreshToken = session.getRefreshToken().getToken();
        resolve({ idToken, accessToken, refreshToken });
      });
    });
  }
};