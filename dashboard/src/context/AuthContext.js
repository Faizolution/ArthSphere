import React, {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
} from "react";
import apiClient from "../api/apiClient";

const AuthContext = createContext({
  user: null,
  business: null,
  businesses: [],
  token: null,
  businessVersion: 0,
  isAuthenticated: false,
  isLoading: true,
  login: async () => {},
  register: async () => {},
  logout: () => {},
  switchBusiness: () => {},
  refreshAuthContext: async () => {},
});

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [business, setBusiness] = useState(null);
  const [businesses, setBusinesses] = useState([]);
  const [token, setToken] = useState(null);
  const [businessVersion, setBusinessVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const clearLocalState = useCallback(() => {
    localStorage.removeItem("arthsphere_token");
    localStorage.removeItem("arthsphere_refresh_token");
    localStorage.removeItem("arthsphere_user");
    localStorage.removeItem("arthsphere_business_id");
    setToken(null);
    setUser(null);
    setBusiness(null);
    setBusinesses([]);
  }, []);

  const refreshAuthContext = useCallback(
    async (preferredBusinessId = null) => {
      const response = await apiClient.get("/api/auth/me");
      const userData = response.data.user;
      const userBusinesses = response.data.businesses || [];

      setUser(userData);
      setBusinesses(userBusinesses);

      const targetId =
        preferredBusinessId || localStorage.getItem("arthsphere_business_id");

      let activeBiz = targetId
        ? userBusinesses.find((b) => b.id === targetId)
        : null;
      if (!activeBiz && userBusinesses.length > 0) {
        activeBiz = userBusinesses[0];
      }
      if (activeBiz) {
        localStorage.setItem("arthsphere_business_id", activeBiz.id);
      }
      setBusiness(activeBiz || null);
      setBusinessVersion((v) => v + 1);
      return activeBiz;
    },
    []
  );

  useEffect(() => {
    const initializeAuth = async () => {
      const storedToken = localStorage.getItem("arthsphere_token");
      if (!storedToken) {
        setIsLoading(false);
        return;
      }

      setToken(storedToken);

      try {
        await refreshAuthContext();
      } catch (err) {
        console.warn("Session verification failed. Clearing expired credentials.");
        clearLocalState();
      } finally {
        setIsLoading(false);
      }
    };

    initializeAuth();
  }, [refreshAuthContext, clearLocalState]);

  const login = async (email, password) => {
    const response = await apiClient.post("/api/auth/login", {
      email,
      password,
    });

    const {
      token: receivedToken,
      refreshToken: receivedRefreshToken,
      user: receivedUser,
      businesses: receivedBusinesses,
      currentBusinessId,
    } = response.data;

    localStorage.setItem("arthsphere_token", receivedToken);
    if (receivedRefreshToken) {
      localStorage.setItem("arthsphere_refresh_token", receivedRefreshToken);
    }
    localStorage.setItem("arthsphere_user", JSON.stringify(receivedUser));

    setToken(receivedToken);
    setUser(receivedUser);
    setBusinesses(receivedBusinesses || []);

    const activeBiz =
      receivedBusinesses?.find((b) => b.id === currentBusinessId) ||
      receivedBusinesses?.[0] ||
      null;

    if (activeBiz) {
      localStorage.setItem("arthsphere_business_id", activeBiz.id);
      setBusiness(activeBiz);
    }
    setBusinessVersion((v) => v + 1);

    return response.data;
  };

  const register = async (name, email, password, businessName) => {
    const response = await apiClient.post("/api/auth/register", {
      name,
      email,
      password,
      businessName,
    });

    const {
      token: receivedToken,
      refreshToken: receivedRefreshToken,
      user: receivedUser,
      business: receivedBusiness,
    } = response.data;

    localStorage.setItem("arthsphere_token", receivedToken);
    if (receivedRefreshToken) {
      localStorage.setItem("arthsphere_refresh_token", receivedRefreshToken);
    }
    localStorage.setItem("arthsphere_user", JSON.stringify(receivedUser));

    if (receivedBusiness && receivedBusiness.id) {
      localStorage.setItem("arthsphere_business_id", receivedBusiness.id);
      setBusiness(receivedBusiness);
      setBusinesses([receivedBusiness]);
    }

    setToken(receivedToken);
    setUser(receivedUser);
    setBusinessVersion((v) => v + 1);

    return response.data;
  };

  const logout = () => {
    const storedRefresh = localStorage.getItem("arthsphere_refresh_token");
    if (storedRefresh) {
      apiClient
        .post("/api/auth/logout", { refreshToken: storedRefresh })
        .catch(() => {});
    }
    clearLocalState();
  };

  const switchBusiness = (businessId) => {
    const target = businesses.find((b) => b.id === businessId);
    if (target) {
      localStorage.setItem("arthsphere_business_id", target.id);
      setBusiness(target);
      setBusinessVersion((v) => v + 1);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        business,
        businesses,
        token,
        businessVersion,
        isAuthenticated: !!token && !!user,
        isLoading,
        login,
        register,
        logout,
        switchBusiness,
        refreshAuthContext,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);

export default AuthContext;
