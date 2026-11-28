import { useEffect, useState } from 'react';

interface MiniAppBackButton {
  show: () => void;
  hide: () => void;
  onClick: (cb: () => void) => void;
  offClick: (cb: () => void) => void;
}

interface MiniAppUser {
  id?: number | string;
  first_name?: string;
  last_name?: string;
  username?: string;
}

interface MiniAppSdk {
  initData?: string;
  initDataUnsafe?: {
    user?: MiniAppUser;
  };
  platform?: string;
  ready?: () => void;
  expand?: () => void;
  close?: () => void;
  setHeaderColor?: (color: string) => void;
  setBackgroundColor?: (color: string) => void;
  setBottomBarColor?: (color: string) => void;
  openLink?: (url: string) => void;
  BackButton?: MiniAppBackButton;
}

declare global {
  interface Window {
    Telegram?: {
      WebApp?: MiniAppSdk;
    };
    WebApp?: MiniAppSdk;
  }
}

export type MiniAppPlatform = 'none' | 'telegram' | 'max';

interface DetectedMiniApp {
  platform: MiniAppPlatform;
  sdk: MiniAppSdk | null;
}

function detectMiniApp(): DetectedMiniApp {
  if (typeof window === 'undefined') {
    return { platform: 'none', sdk: null };
  }

  const tg = window.Telegram?.WebApp;
  const search = window.location.search;
  const hash = window.location.hash;

  const isTgContext =
    Boolean(tg?.initData) ||
    Boolean(tg?.initDataUnsafe?.user?.id) ||
    (Boolean(tg?.platform) && tg?.platform !== 'unknown') ||
    hash.includes('tgWebAppData') ||
    search.includes('tgWebApp');

  if (tg && isTgContext) {
    return { platform: 'telegram', sdk: tg };
  }

  const max = window.WebApp;
  const ua = window.navigator.userAgent.toLowerCase();
  const isMaxContext =
    Boolean(max?.initData) ||
    Boolean(max?.initDataUnsafe?.user?.id) ||
    search.includes('WebAppStartParam') ||
    hash.includes('WebAppData') ||
    (Boolean(max) && (ua.includes('max/') || ua.includes('maxapp')));

  if (max && isMaxContext) {
    return { platform: 'max', sdk: max };
  }

  return { platform: 'none', sdk: null };
}

function formatUserName(user?: MiniAppUser): string {
  if (!user) return '';
  return [user.first_name, user.last_name].filter(Boolean).join(' ').trim();
}

function getMiniAppUserId(sdk: MiniAppSdk | null): string {
  const uid = sdk?.initDataUnsafe?.user?.id;
  return uid !== undefined && uid !== null ? String(uid) : '';
}

function getMiniAppUsername(sdk: MiniAppSdk | null): string {
  return sdk?.initDataUnsafe?.user?.username ? String(sdk.initDataUnsafe.user.username) : '';
}

export function useMiniApp(options?: {
  hasOpenOverlay?: boolean;
  onBack?: () => void;
}) {
  const [platform, setPlatform] = useState<MiniAppPlatform>(() => detectMiniApp().platform);
  const [userName, setUserName] = useState<string>(() =>
    formatUserName(detectMiniApp().sdk?.initDataUnsafe?.user),
  );
  const [userId, setUserId] = useState<string>(() => getMiniAppUserId(detectMiniApp().sdk));
  const [userHandle, setUserHandle] = useState<string>(() => getMiniAppUsername(detectMiniApp().sdk));

  useEffect(() => {
    let initialized = false;

    const tryInit = () => {
      const detected = detectMiniApp();
      if (detected.platform === 'none' || !detected.sdk) return;

      setPlatform(detected.platform);
      const nextName = formatUserName(detected.sdk.initDataUnsafe?.user);
      if (nextName) setUserName(nextName);
      const nextId = getMiniAppUserId(detected.sdk);
      if (nextId) setUserId(nextId);
      const nextHandle = getMiniAppUsername(detected.sdk);
      if (nextHandle) setUserHandle(nextHandle);

      if (!initialized) {
        initialized = true;
        try {
          detected.sdk.ready?.();
          detected.sdk.expand?.();
          detected.sdk.setHeaderColor?.('#0C0D0D');
          detected.sdk.setBackgroundColor?.('#0C0D0D');
          detected.sdk.setBottomBarColor?.('#0C0D0D');
        } catch {
          // Ignore unsupported SDK methods in older client builds
        }
      }
    };

    tryInit();

    const tgScript = document.getElementById('tg-webapp-sdk');
    const maxScript = document.getElementById('max-webapp-sdk');
    tgScript?.addEventListener('load', tryInit);
    maxScript?.addEventListener('load', tryInit);

    return () => {
      tgScript?.removeEventListener('load', tryInit);
      maxScript?.removeEventListener('load', tryInit);
    };
  }, []);

  const hasOpenOverlay = Boolean(options?.hasOpenOverlay);
  const onBack = options?.onBack;

  useEffect(() => {
    const { sdk } = detectMiniApp();
    const backBtn = sdk?.BackButton;
    if (!backBtn) return;

    const handleBack = () => {
      if (onBack) {
        onBack();
      }
    };

    if (hasOpenOverlay) {
      backBtn.show();
      backBtn.onClick(handleBack);
    } else {
      backBtn.hide();
    }

    return () => {
      backBtn.offClick(handleBack);
    };
  }, [platform, hasOpenOverlay, onBack]);

  return {
    isMiniApp: platform !== 'none',
    miniAppPlatform: platform,
    miniAppUserName: userName,
    miniAppUserId: userId,
    miniAppUserHandle: userHandle,
  };
}
