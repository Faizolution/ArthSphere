import axios from "axios";

const API_BASE_URL =
  process.env.REACT_APP_API_URL || "http://localhost:3002";

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  withCredentials: true,
  timeout: 15000,
});

let refreshPromise = null;

function clearStoredSession() {
  localStorage.removeItem("arthsphere_token");
  localStorage.removeItem("arthsphere_refresh_token");
  localStorage.removeItem("arthsphere_user");
  localStorage.removeItem("arthsphere_business_id");
}

// Request interceptor: attach token and business context
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("arthsphere_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }

    const businessId = localStorage.getItem("arthsphere_business_id");
    if (businessId) {
      config.headers["x-business-id"] = businessId;
    }

    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor: attempt one silent refresh on 401, then clear session if invalid
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config || {};
    const status = error.response?.status;
    const url = originalRequest.url || "";

    const isAuthRoute =
      url.includes("/api/auth/login") ||
      url.includes("/api/auth/register") ||
      url.includes("/api/auth/refresh") ||
      url.includes("/api/auth/logout");

    if (status === 401 && !isAuthRoute && !originalRequest._retry) {
      const storedRefreshToken = localStorage.getItem("arthsphere_refresh_token");
      if (storedRefreshToken) {
        originalRequest._retry = true;
        try {
          if (!refreshPromise) {
            refreshPromise = axios
              .post(
                `${API_BASE_URL}/api/auth/refresh`,
                { refreshToken: storedRefreshToken },
                { withCredentials: true }
              )
              .finally(() => {
                refreshPromise = null;
              });
          }

          const refreshRes = await refreshPromise;
          const nextToken = refreshRes.data?.token;
          const nextRefresh = refreshRes.data?.refreshToken;

          if (nextToken) {
            localStorage.setItem("arthsphere_token", nextToken);
            if (nextRefresh) {
              localStorage.setItem("arthsphere_refresh_token", nextRefresh);
            }
            originalRequest.headers = originalRequest.headers || {};
            originalRequest.headers.Authorization = `Bearer ${nextToken}`;
            return apiClient(originalRequest);
          }
        } catch (_) {
          // Fall through to clearing expired credentials
        }
      }

      clearStoredSession();
      if (window.location.pathname !== "/login") {
        window.location.href = "/login";
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
