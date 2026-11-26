// App shell only: the viewer never loads this module.
window.CloudAuth = (() => {
  let clerk;
  let identity = null;
  const listeners = new Set();
  let revision = 0;
  let activeSessionKey = null;
  let pendingSessionKey = null;

  async function loadScript(src, publishableKey) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.crossOrigin = "anonymous";
      if (publishableKey) script.dataset.clerkPublishableKey = publishableKey;
      const timer = setTimeout(() => reject(new Error("Không thể tải dịch vụ đăng nhập. Hãy thử tải lại trang.")), 20000);
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => { clearTimeout(timer); reject(new Error("Không thể tải dịch vụ đăng nhập.")); };
      document.head.append(script);
    });
  }

  async function init(apiBase, onState) {
    listeners.add(onState);
    const key = window.CLOUD_MVP_CONFIG?.clerkPublishableKey || "";
    if (!/^pk_(test|live)_[A-Za-z0-9=]+$/.test(key)) throw new Error("Chưa cấu hình đăng nhập. Cần Clerk publishable key trong cloud-config.js.");
    const domain = atob(key.split("_")[2]).replace(/\$$/, "");
    if (!/^[a-zA-Z0-9.-]+$/.test(domain) || !domain.includes(".")) throw new Error("Cấu hình Clerk không hợp lệ.");
    await loadScript(`https://${domain}/npm/@clerk/ui@1/dist/ui.browser.js`);
    await loadScript(`https://${domain}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`, key);
    clerk = window.Clerk;
    await clerk.load({
      ui: { ClerkUI: window.__internal_ClerkUICtor },
      localization: {
        signIn: { start: {
          title: "Sign in to Tri Labs",
          titleCombined: "Sign in to Tri Labs",
          subtitle: "Continue with Google or email.",
          subtitleCombined: "Continue with Google or email.",
        } },
        signUp: { start: {
          title: "Sign in to Tri Labs",
          titleCombined: "Sign in to Tri Labs",
          subtitle: "Continue with Google or email.",
          subtitleCombined: "Continue with Google or email.",
        } },
      },
      appearance: { variables: {
        colorPrimary: "#29312e",
        colorText: "#202523",
        colorBackground: "#ffffff",
        fontFamily: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        borderRadius: "0.5rem",
      } },
    });
    const update = async ({ user, session }) => {
      const sessionKey = user && session ? `${user.id}:${session.id}` : null;
      if (sessionKey && ((identity && activeSessionKey === sessionKey) || pendingSessionKey === sessionKey)) return;
      pendingSessionKey = sessionKey;
      const current = ++revision;
      identity = null;
      for (const listener of listeners) listener({ status: "checking" });
      if (!user || !session) {
        activeSessionKey = null;
        if (current !== revision) return;
        pendingSessionKey = null;
        activeSessionKey = sessionKey;
        for (const listener of listeners) listener({ status: "signed-out" });
        return;
      }
      try {
        const token = await session.getToken();
        const response = await fetch(`${apiBase}/api/auth/session`, { headers: { Authorization: `Bearer ${token}` } });
        if (!response.ok) throw new Error("API chưa xác nhận được phiên đăng nhập. Kiểm tra cấu hình Clerk và thử lại.");
        const body = await response.json();
        if (body.user?.id !== user.id) throw new Error("Phiên đăng nhập không khớp tài khoản.");
        if (current !== revision) return;
        pendingSessionKey = null;
        activeSessionKey = sessionKey;
        identity = { id: user.id, label: user.primaryEmailAddress?.emailAddress || user.fullName || "Tài khoản của bạn" };
        for (const listener of listeners) listener({ status: "signed-in", user: identity });
      } catch (error) {
        if (current === revision) pendingSessionKey = null;
        if (current === revision) for (const listener of listeners) listener({ status: "error", message: error.message });
      }
    };
    clerk.addListener(({ user, session }) => { void update({ user, session }); });
    // addListener immediately delivers the current resources.
  }

  return {
    init,
    async token() {
      if (!identity || !clerk?.session) throw new Error("Hãy đăng nhập để quản lý dự án.");
      const current = revision;
      const token = await clerk.session.getToken();
      if (current !== revision || !identity) throw new Error("Phiên đăng nhập đã thay đổi.");
      if (!token) throw new Error("Phiên đăng nhập đã hết hạn.");
      return token;
    },
    // Clerk handles account creation/verification; enabled methods belong to the instance settings.
    signIn() { clerk?.openSignIn({ withSignUp: true, transferable: true, forceRedirectUrl: location.href, signUpForceRedirectUrl: location.href }); },
    async signOut() {
      identity = null;
      activeSessionKey = null;
      pendingSessionKey = null;
      ++revision;
      for (const listener of listeners) listener({ status: "checking" });
      try {
        await clerk?.signOut();
        ++revision;
        identity = null;
        for (const listener of listeners) listener({ status: "signed-out" });
      }
      catch (error) { for (const listener of listeners) listener({ status: "error", message: "Không thể đăng xuất. Hãy thử lại." }); throw error; }
    },
  };
})();
