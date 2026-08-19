import { getAuth } from "../utils/localStorage";

// ✅ API Base URL Configuration
// Uses environment variable or falls back to localhost:4000 for local development
const rawApiUrl =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
    ? 'http://localhost:4000/api/'
    : '/api/'); // Same-origin via ALB path routing (no custom domain)

export const API_BASE_URL = rawApiUrl.endsWith('/') ? rawApiUrl : `${rawApiUrl}/`;

if (typeof window !== 'undefined') {
  console.log('🌐 API_BASE_URL:', API_BASE_URL);
  console.log(getAuth(), 'datas');
}
const API_KEY: string = "2cf7b492-3c1c-427c-8e48-75469fbf28d8";

// ✅ Helper function to check if token is expired
function isTokenExpired(token: string | null): boolean {
  if (!token || token === "null" || token === "undefined") return true;
  
  try {
    const base64Url = token.split('.')[1];
    if (!base64Url) return true;
    
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const jsonPayload = decodeURIComponent(
      atob(base64).split('').map(c => '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2)).join('')
    );
    
    const { exp } = JSON.parse(jsonPayload);
    if (!exp) return true;
    
    const isExpired = exp < Math.floor(Date.now() / 1000);
    
    if (isExpired) {
      console.warn('⚠️ JWT token has expired!', {
        exp: new Date(exp * 1000).toISOString(),
        now: new Date().toISOString()
      });
    }
    
    return isExpired;
  } catch (error) {
    console.error('❌ Error checking token expiration:', error);
    return true;
  }
}

// ✅ Function to refresh token using Cognito refresh token
async function refreshAuthToken(): Promise<string | null> {
  try {
    const authData = localStorage.getItem("auth");
    if (!authData) {
      console.warn('⚠️ No auth data found in localStorage');
      return null;
    }

    const auth = JSON.parse(authData);
    const refreshToken = auth?.tokens?.RefreshToken;
    const email = auth?.email;
    
    if (!refreshToken) {
      console.warn('⚠️ No refresh token found');
      return null;
    }

    console.log('🔄 Attempting to refresh token via backend...');
    
    const res = await fetch(`${API_BASE_URL}refresh-token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken, email }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => null);
      console.error('❌ Token refresh failed:', errData?.error || res.statusText);
      return null;
    }

    const result = await res.json();
    const newIdToken = result?.tokens?.IdToken;

    if (newIdToken) {
      // Update stored auth data with new tokens (keep existing RefreshToken)
      auth.tokens = {
        ...auth.tokens,
        ...result.tokens,
      };
      localStorage.setItem("auth", JSON.stringify(auth));
      console.log('✅ Token refreshed successfully');
      return newIdToken;
    }

    console.warn('⚠️ No IdToken in refresh response');
    return null;
  } catch (error) {
    console.error('❌ Error refreshing token:', error);
    return null;
  }
}

async function apiClient<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const isPublicEndpoint = endpoint.includes('login') || 
                           endpoint.includes('register') || 
                           endpoint.includes('forgot-password') || 
                           endpoint.includes('reset-password');
  
  // ✅ Get token
  let token = localStorage.getItem("jwttoken");
  if (token) {
    try {
      token = JSON.parse(token);
    } catch (e) {
      console.warn('⚠️ Error parsing token from localStorage', e);
      token = null;
    }
  }
  
  // ✅ Only check expiration if we have a token AND it's not a public endpoint
  // This prevents blocking login/register when an old token exists
  if (token && !isPublicEndpoint && isTokenExpired(token)) {
    console.warn('⚠️ Token expired, attempting refresh...');
    const newToken = await refreshAuthToken();
    
    if (newToken) {
      token = newToken;
      localStorage.setItem("jwttoken", JSON.stringify(newToken));
      console.log('✅ Token refreshed successfully');
    } else {
      console.warn('⚠️ Token refresh failed — session ending.');
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("auth:session-expired"));
      }
      throw new Error('Session expired. Please log in again.');
    }
  }

  const baseUrl = API_BASE_URL.endsWith('/') ? API_BASE_URL : `${API_BASE_URL}/`;
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint.slice(1) : endpoint;

  const res = await fetch(`${baseUrl}${cleanEndpoint}`, {
    ...options,
    headers: {
      ...(isFormData ? {} : { "Content-Type": "application/json" }),
      "x-api-key": API_KEY,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  // ✅ Parse JSON once
  const data = await res.json().catch(() => null);

  if (!res.ok) {
    // Only treat auth-middleware 401 as a MinRV session expiry (registry errors use success:false + message)
    const isJwtAuthFailure =
      res.status === 401 &&
      data?.error &&
      data?.success !== false;

    if (isJwtAuthFailure) {
      console.error('❌ 401 Unauthorized - JWT missing or invalid');
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("auth:session-expired"));
      }
      throw new Error('Session expired. Please refresh the page and login again.');
    }

    throw new Error(
      data?.message || data?.error || `API error: ${res.status} ${res.statusText}`
    );
  }

  return data as T; // ✅ return parsed data
}

export default apiClient;
