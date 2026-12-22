import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  Plus,
  Pencil,
  Trash2,
  Upload,
  Search,
  Package,
  FolderOpen,
  ClipboardList,
  Check,
  Lock,
  LogOut,
  Eye,
  EyeOff,
  BarChart3,
  Calendar,
  RefreshCw,
  Megaphone,
  Copy,
  Send,
  Users,
  TrendingUp,
  Activity,
  Trophy,
  Gift,
  Ticket,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Newspaper,
  KeyRound,
  ExternalLink,
  Settings,
  Clock,
  Truck,
  CreditCard,
  Store,
  Bell,
  PauseCircle,
  PlayCircle,
  CheckCircle2,
  Percent,
  ArrowUp,
  ArrowDown,
  Images,
} from 'lucide-react';
import {
  Category,
  ContestConfig,
  DEFAULT_STORE_SETTINGS,
  HeroSlide,
  HeroSlideActionType,
  HeroSlideImageLayout,
  Order,
  Product,
  ProductVariant,
  StoreSettings,
  VisitAnalyticsSummary,
  VkFeedConfig,
  VkPostItem,
  formatPrice,
  formatQuantity,
  getStoreOpenStatus,
  normalizeSearchText,
  normalizeStoreSettings,
  pluralizeRu,
} from '../types/store';
import { HERO_PRESET_IMAGES, resolveHeroSlideImage } from '../lib/heroSlideAssets';
import { ResilientImage } from './ResilientImage';
import { DetailedAnalyticsModal } from './DetailedAnalyticsModal';

type SettingsSubTab =
  | 'hours'
  | 'delivery'
  | 'checkout'
  | 'contacts'
  | 'notifications'
  | 'broadcast'
  | 'announcement'
  | 'vk'
  | 'contest';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  products: Product[];
  heroSlides?: HeroSlide[];
  orders: Order[];
  settings?: StoreSettings;
  adminToken?: string | null;
  onAdminTokenChange?: (token: string | null) => void;
  onRefreshStore: () => Promise<void>;
  onRefreshOrders: (tokenOverride?: string | null) => Promise<void>;
  onRefreshVk?: () => Promise<void>;
}

type AdminTab = 'products' | 'categories' | 'slides' | 'orders' | 'stats' | 'settings';
type StatsPreset = 'today' | 'yesterday' | 'week' | 'month' | 'all' | 'custom';

interface AdminVkPayload {
  config: VkFeedConfig;
  tokenInfo: {
    hasToken: boolean;
    maskedToken: string;
    source: 'env' | 'saved' | 'none';
  };
  groupName: string;
  groupAvatar?: string;
  groupUrl: string;
  previewPosts: VkPostItem[];
  updatedAt?: string;
  lastError?: string;
}

interface AdminContestEligibleOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  total: number;
  status: Order['status'];
  createdAt: string;
  tickets: number;
}

interface AdminContestPayload {
  contest: ContestConfig;
  eligibleOrdersCount: number;
  totalTickets: number;
  eligiblePreview: AdminContestEligibleOrder[];
  telegramSentTo?: number;
}

interface BroadcastHistoryItem {
  id: string;
  createdAt: string;
  isTest: boolean;
  text: string;
  imageUrl?: string;
  channels: { telegram: boolean; max: boolean };
  telegramTargeted: number;
  telegramSent: number;
  maxTargeted: number;
  maxSent: number;
}

interface BroadcastAudiencePayload {
  telegramCount: number;
  maxCount: number;
  totalCount: number;
  adminTelegramCount: number;
  adminMaxCount: number;
  telegramConfigured: boolean;
  maxConfigured: boolean;
  history: BroadcastHistoryItem[];
}

function toLocalDateStr(d: Date): string {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function getPresetRange(preset: Exclude<StatsPreset, 'custom'>): { from: string; to: string } {
  const now = new Date();
  const today = toLocalDateStr(now);
  if (preset === 'today') {
    return { from: today, to: today };
  }
  if (preset === 'yesterday') {
    const y = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    const yStr = toLocalDateStr(y);
    return { from: yStr, to: yStr };
  }
  if (preset === 'week') {
    const w = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
    return { from: toLocalDateStr(w), to: today };
  }
  if (preset === 'month') {
    const m = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
    return { from: toLocalDateStr(m), to: today };
  }
  return { from: '', to: '' };
}

const ORDER_STATUSES: Order['status'][] = [
  'Новый',
  'Принят',
  'В сборке',
  'В доставке',
  'Доставляется',
  'Выполнен',
  'Завершён',
  'Отменён',
];

async function uploadImageFile(file: File, adminToken?: string | null): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Не удалось прочитать файл'));
    reader.readAsDataURL(file);
  });

  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (adminToken) {
    headers.Authorization = `Bearer ${adminToken}`;
  }

  const res = await fetch('/api/upload', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify({ filename: file.name, dataUrl }),
  });

  if (!res.ok) {
    const err = (await res.json()) as { error?: string };
    throw new Error(err.error || 'Ошибка загрузки изображения');
  }
  const data = (await res.json()) as { url: string };
  return data.url;
}

export function AdminPanelModal({
  isOpen,
  onClose,
  categories,
  products,
  heroSlides = [],
  orders,
  settings = DEFAULT_STORE_SETTINGS,
  adminToken,
  onAdminTokenChange,
  onRefreshStore,
  onRefreshOrders,
  onRefreshVk,
}: AdminPanelModalProps) {
  const adminTokenRef = useRef<string | null | undefined>(adminToken);
  adminTokenRef.current = adminToken;
  const [refreshingOrders, setRefreshingOrders] = useState(false);
  const [authLoading, setAuthLoading] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [passwordConfigured, setPasswordConfigured] = useState(true);
  const [passwordInput, setPasswordInput] = useState('');
  const [passwordConfirm, setPasswordConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authError, setAuthError] = useState('');
  const [authSubmitting, setAuthSubmitting] = useState(false);

  const [tab, setTab] = useState<AdminTab>('products');
  const [search, setSearch] = useState('');
  const [orderSearch, setOrderSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [saving, setSaving] = useState(false);

  // Product editor state
  const [editingProduct, setEditingProduct] = useState<Partial<Product> | null>(null);
  const [isNewProduct, setIsNewProduct] = useState(false);

  // Fast inline price / variant price drafts in the products table
  const [inlinePrices, setInlinePrices] = useState<Record<string, string>>({});
  const [inlineVariantPrices, setInlineVariantPrices] = useState<
    Record<string, Record<string, string>>
  >({});
  const [savingInlineId, setSavingInlineId] = useState<string | null>(null);

  // Category editor state
  const [editingCategory, setEditingCategory] = useState<Partial<Category> | null>(null);
  const [isNewCategory, setIsNewCategory] = useState(false);

  // Hero slide editor state
  const [editingSlide, setEditingSlide] = useState<Partial<HeroSlide> | null>(null);
  const [isNewSlide, setIsNewSlide] = useState(false);
  const [confirmDeleteSlideId, setConfirmDeleteSlideId] = useState<string | null>(null);

  // Order total edit state (for weighted products)
  const [editingOrderTotalId, setEditingOrderTotalId] = useState<string | null>(null);
  const [orderTotalInput, setOrderTotalInput] = useState<string>('');

  // Statistics date filter state (defaults to all time so orders are immediately visible)
  const [statsPreset, setStatsPreset] = useState<StatsPreset>('all');
  const [statsFrom, setStatsFrom] = useState<string>('');
  const [statsTo, setStatsTo] = useState<string>('');
  const [visitAnalytics, setVisitAnalytics] = useState<VisitAnalyticsSummary | null>(null);
  const [isDetailedStatsOpen, setIsDetailedStatsOpen] = useState(false);
  const statsRangeRef = useRef({ from: statsFrom, to: statsTo });
  statsRangeRef.current = { from: statsFrom, to: statsTo };

  const fetchAdminAnalytics = useCallback(
    async (fromDate?: string, toDate?: string, tokenOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
      const params = new URLSearchParams();
      if (fromDate) params.set('from', fromDate);
      if (toDate) params.set('to', toDate);
      const qs = params.toString();
      try {
        const res = await fetch(`/api/admin/analytics${qs ? `?${qs}` : ''}`, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) return;
        const data = (await res.json()) as VisitAnalyticsSummary;
        setVisitAnalytics(data);
      } catch {
        // Keep current analytics
      }
    },
    [],
  );

  const handleRefreshDetailedAnalytics = useCallback(async () => {
    setRefreshingOrders(true);
    try {
      await Promise.all([
        onRefreshOrders(adminTokenRef.current),
        fetchAdminAnalytics(statsRangeRef.current.from, statsRangeRef.current.to),
      ]);
    } finally {
      setRefreshingOrders(false);
    }
  }, [onRefreshOrders, fetchAdminAnalytics]);

  // Store settings draft & sub-tab
  const [settingsSubTab, setSettingsSubTab] = useState<SettingsSubTab>('hours');
  const [settingsDraft, setSettingsDraft] = useState<StoreSettings>(() =>
    normalizeStoreSettings(settings),
  );
  const [slotsDraftText, setSlotsDraftText] = useState<string>(() =>
    normalizeStoreSettings(settings).deliverySlots.join('\n'),
  );
  useEffect(() => {
    const normalized = normalizeStoreSettings(settings);
    setSettingsDraft(normalized);
    setSlotsDraftText(normalized.deliverySlots.join('\n'));
  }, [settings]);

  // Contest / Raffle state
  const [contestDraft, setContestDraft] = useState<ContestConfig | null>(null);
  const [contestStats, setContestStats] = useState<{
    eligibleOrdersCount: number;
    totalTickets: number;
    eligiblePreview: AdminContestEligibleOrder[];
  }>({
    eligibleOrdersCount: 0,
    totalTickets: 0,
    eligiblePreview: [],
  });
  const [contestLoading, setContestLoading] = useState(false);
  const [contestDrawing, setContestDrawing] = useState(false);
  const [contestSendTelegramOnDraw, setContestSendTelegramOnDraw] = useState(true);
  const [confirmResetDraw, setConfirmResetDraw] = useState(false);
  const [showEligibleList, setShowEligibleList] = useState(false);
  const [showDrawHistory, setShowDrawHistory] = useState(false);

  const applyContestPayload = useCallback((payload: AdminContestPayload) => {
    setContestDraft(payload.contest);
    setContestStats({
      eligibleOrdersCount: payload.eligibleOrdersCount || 0,
      totalTickets: payload.totalTickets || 0,
      eligiblePreview: Array.isArray(payload.eligiblePreview) ? payload.eligiblePreview : [],
    });
  }, []);

  const fetchAdminContest = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
      setContestLoading(true);
      try {
        const res = await fetch('/api/admin/contest', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) return;
        const data = (await res.json()) as AdminContestPayload;
        applyContestPayload(data);
      } catch {
        // Keep current contest state
      } finally {
        setContestLoading(false);
      }
    },
    [applyContestPayload],
  );

  // VK Feed admin state
  const [vkDraft, setVkDraft] = useState<VkFeedConfig | null>(null);
  const [vkTokenInfo, setVkTokenInfo] = useState<AdminVkPayload['tokenInfo']>({
    hasToken: false,
    maskedToken: '',
    source: 'none',
  });
  const [vkTokenInput, setVkTokenInput] = useState('');
  const [showVkTokenInput, setShowVkTokenInput] = useState(false);
  const [vkPreviewPosts, setVkPreviewPosts] = useState<VkPostItem[]>([]);
  const [vkMeta, setVkMeta] = useState<{
    groupName: string;
    groupUrl: string;
    updatedAt?: string;
    lastError?: string;
  }>({
    groupName: 'ПИКНИК · ВКонтакте',
    groupUrl: 'https://vk.com/piknik_knd',
  });
  const [vkLoading, setVkLoading] = useState(false);

  const applyVkPayload = useCallback((payload: AdminVkPayload) => {
    setVkDraft(payload.config);
    setVkTokenInfo(payload.tokenInfo);
    setVkPreviewPosts(Array.isArray(payload.previewPosts) ? payload.previewPosts : []);
    setVkMeta({
      groupName: payload.groupName || 'ПИКНИК · ВКонтакте',
      groupUrl: payload.groupUrl || 'https://vk.com/piknik_knd',
      updatedAt: payload.updatedAt,
      lastError: payload.lastError,
    });
  }, []);

  const fetchAdminVk = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
      setVkLoading(true);
      try {
        const res = await fetch('/api/admin/vk', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) return;
        const data = (await res.json()) as AdminVkPayload;
        applyVkPayload(data);
      } catch {
        // Keep current VK state
      } finally {
        setVkLoading(false);
      }
    },
    [applyVkPayload],
  );

  // MAX notification-only token & recipient IDs (stored separately from public store settings)
  const [maxChatIdsDraft, setMaxChatIdsDraft] = useState<string>('');
  const [maxTokenInfo, setMaxTokenInfo] = useState<{
    hasToken: boolean;
    maskedToken: string;
    source: 'env' | 'saved' | 'none';
  }>({
    hasToken: false,
    maskedToken: '',
    source: 'none',
  });
  const [maxTokenInput, setMaxTokenInput] = useState<string>('');
  const [showMaxTokenInput, setShowMaxTokenInput] = useState(false);
  const [maxTokenSaving, setMaxTokenSaving] = useState(false);
  const [maxChatsLoading, setMaxChatsLoading] = useState(false);
  const [maxDiscoveredChats, setMaxDiscoveredChats] = useState<
    Array<{ id: string; label: string; kind: 'chat' | 'user' }>
  >([]);
  const [maxChatsHint, setMaxChatsHint] = useState<string>('');

  const fetchAdminMaxNotifications = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
    try {
      const res = await fetch('/api/admin/max-notifications', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data = (await res.json()) as {
        maxChatIds?: string;
        tokenInfo?: { hasToken: boolean; maskedToken: string; source: 'env' | 'saved' | 'none' };
      };
      setMaxChatIdsDraft(typeof data.maxChatIds === 'string' ? data.maxChatIds : '');
      if (data.tokenInfo) {
        setMaxTokenInfo(data.tokenInfo);
      }
    } catch {
      // Keep current MAX recipients draft
    }
  }, []);

  const saveMaxNotificationsConfig = async (opts?: {
    clearToken?: boolean;
    successMsg?: string;
    chatIdsOverride?: string;
    omitChatIds?: boolean;
  }): Promise<boolean> => {
    const trimmedToken = maxTokenInput.trim();
    const res = await fetch('/api/admin/max-notifications', {
      method: 'PUT',
      credentials: 'include',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...(!opts?.omitChatIds
          ? { maxChatIds: opts?.chatIdsOverride !== undefined ? opts.chatIdsOverride : maxChatIdsDraft }
          : {}),
        ...(trimmedToken && !opts?.clearToken ? { maxBotToken: trimmedToken } : {}),
        ...(opts?.clearToken ? { clearToken: true } : {}),
      }),
    });
    if (res.status === 401) {
      handleUnauthorized();
      return false;
    }
    if (!res.ok) {
      throw new Error('Не удалось сохранить настройки MAX');
    }
    const data = (await res.json()) as {
      maxChatIds?: string;
      tokenInfo?: { hasToken: boolean; maskedToken: string; source: 'env' | 'saved' | 'none' };
    };
    if (typeof data.maxChatIds === 'string') {
      setMaxChatIdsDraft(data.maxChatIds);
    }
    if (data.tokenInfo) {
      setMaxTokenInfo(data.tokenInfo);
    }
    if (trimmedToken || opts?.clearToken) {
      setMaxTokenInput('');
    }
    if (opts?.successMsg) {
      notify(opts.successMsg);
    }
    return true;
  };

  const handleSaveMaxTokenOnly = async () => {
    if (!maxTokenInput.trim()) return;
    setMaxTokenSaving(true);
    setMaxChatsHint('');
    try {
      await saveMaxNotificationsConfig({
        omitChatIds: true,
        successMsg: 'Токен бота MAX сохранён',
      });
    } catch (err) {
      setMaxChatsHint(err instanceof Error ? err.message : 'Не удалось сохранить токен MAX');
    } finally {
      setMaxTokenSaving(false);
    }
  };

  const handleClearMaxToken = async () => {
    setMaxTokenSaving(true);
    setMaxChatsHint('');
    try {
      await saveMaxNotificationsConfig({
        clearToken: true,
        omitChatIds: true,
        successMsg: 'Сохранённый токен MAX удалён',
      });
    } catch (err) {
      setMaxChatsHint(err instanceof Error ? err.message : 'Не удалось удалить токен MAX');
    } finally {
      setMaxTokenSaving(false);
    }
  };

  const handleFindMaxChats = async () => {
    setMaxChatsLoading(true);
    setMaxChatsHint('');
    try {
      if (maxTokenInput.trim()) {
        const savedOk = await saveMaxNotificationsConfig();
        if (!savedOk) return;
      }
      const res = await fetch('/api/admin/max-chats', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        configured?: boolean;
        recipients?: Array<{ id: string; label: string; kind: 'chat' | 'user' }>;
        error?: string;
      };
      if (!data.configured) {
        setMaxDiscoveredChats([]);
        setMaxChatsHint(
          data.error || 'Сначала вставьте токен бота MAX выше (из business.max.ru).',
        );
        return;
      }
      const list = Array.isArray(data.recipients) ? data.recipients : [];
      setMaxDiscoveredChats(list);
      if (list.length === 0) {
        setMaxChatsHint(
          data.error ||
            'Пока пусто. Откройте бота в MAX и отправьте ему любое сообщение (или добавьте в нужный чат), затем нажмите кнопку ещё раз.',
        );
      }
    } catch {
      setMaxChatsHint('Не удалось получить список чатов из MAX');
    } finally {
      setMaxChatsLoading(false);
    }
  };

  const [maxTesting, setMaxTesting] = useState(false);
  const handleTestMaxNotification = async () => {
    setMaxTesting(true);
    setMaxChatsHint('');
    try {
      if (maxTokenInput.trim() || maxChatIdsDraft.trim()) {
        const savedOk = await saveMaxNotificationsConfig();
        if (!savedOk) return;
      }
      const res = await fetch('/api/admin/max-test', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ maxChatIds: maxChatIdsDraft }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; sentTo?: number; error?: string };
      if (!res.ok || !data.ok) {
        setMaxChatsHint(data.error || 'Не удалось отправить тестовое сообщение в MAX');
        return;
      }
      notify(`Тестовое сообщение отправлено в MAX (${data.sentTo || 1})`);
    } catch {
      setMaxChatsHint('Ошибка отправки тестового сообщения в MAX');
    } finally {
      setMaxTesting(false);
    }
  };

  // VK notification-only community token & recipient peer IDs
  const [vkNotifyChatIdsDraft, setVkNotifyChatIdsDraft] = useState<string>('');
  const [vkSavedChatIds, setVkSavedChatIds] = useState<string>('');
  const [vkEnvChatIds, setVkEnvChatIds] = useState<string[]>([]);
  const [vkEffectivePeerIds, setVkEffectivePeerIds] = useState<string[]>([]);
  const [vkServerNotifyEnabled, setVkServerNotifyEnabled] = useState<boolean | null>(null);
  const [vkDiagnostics, setVkDiagnostics] = useState<{
    at: string;
    event: 'order' | 'cancel' | 'reminder' | 'test';
    orderNumber?: string;
    status: 'sent' | 'partial' | 'skipped' | 'error';
    summary: string;
  } | null>(null);
  const [vkCommunityTokenInfo, setVkCommunityTokenInfo] = useState<{
    hasToken: boolean;
    maskedToken: string;
    source: 'env' | 'saved' | 'none';
  }>({
    hasToken: false,
    maskedToken: '',
    source: 'none',
  });
  const [vkCommunityTokenInput, setVkCommunityTokenInput] = useState<string>('');
  const [showVkCommunityTokenInput, setShowVkCommunityTokenInput] = useState(false);
  const [vkNotifyTokenSaving, setVkNotifyTokenSaving] = useState(false);
  const [vkIdsSaving, setVkIdsSaving] = useState(false);
  const [vkNotifyChatsLoading, setVkNotifyChatsLoading] = useState(false);
  const [vkNotifyTesting, setVkNotifyTesting] = useState(false);
  const [vkDiscoveredChats, setVkDiscoveredChats] = useState<
    Array<{ id: string; label: string; kind: 'chat' | 'user' }>
  >([]);
  const [vkNotifyChatsHint, setVkNotifyChatsHint] = useState<string>('');

  const applyVkNotificationsPayload = useCallback(
    (data: {
      vkChatIds?: string;
      envChatIds?: string[];
      effectivePeerIds?: string[];
      vkNotifyNewOrders?: boolean;
      diagnostics?: {
        at: string;
        event: 'order' | 'cancel' | 'reminder' | 'test';
        orderNumber?: string;
        status: 'sent' | 'partial' | 'skipped' | 'error';
        summary: string;
      } | null;
      tokenInfo?: { hasToken: boolean; maskedToken: string; source: 'env' | 'saved' | 'none' };
    }) => {
      if (typeof data.vkChatIds === 'string') {
        setVkSavedChatIds(data.vkChatIds);
        setVkNotifyChatIdsDraft(data.vkChatIds);
      }
      if (Array.isArray(data.envChatIds)) {
        setVkEnvChatIds(data.envChatIds);
      }
      if (Array.isArray(data.effectivePeerIds)) {
        setVkEffectivePeerIds(data.effectivePeerIds);
      }
      if (typeof data.vkNotifyNewOrders === 'boolean') {
        setVkServerNotifyEnabled(data.vkNotifyNewOrders);
      }
      if (data.diagnostics !== undefined) {
        setVkDiagnostics(data.diagnostics);
      }
      if (data.tokenInfo) {
        setVkCommunityTokenInfo(data.tokenInfo);
      }
    },
    [],
  );

  const fetchAdminVkNotifications = useCallback(
    async (tokenOverride?: string | null) => {
      const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
      try {
        const res = await fetch('/api/admin/vk-notifications', {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) return;
        const data = (await res.json()) as Parameters<typeof applyVkNotificationsPayload>[0];
        applyVkNotificationsPayload(data);
      } catch {
        // Keep current VK recipients draft
      }
    },
    [applyVkNotificationsPayload],
  );

  const saveVkNotificationsConfig = async (opts?: {
    clearToken?: boolean;
    successMsg?: string;
    chatIdsOverride?: string;
    omitChatIds?: boolean;
    vkNotifyNewOrdersOverride?: boolean;
  }): Promise<boolean> => {
    const trimmedToken = vkCommunityTokenInput.trim();
    const res = await fetch('/api/admin/vk-notifications', {
      method: 'PUT',
      credentials: 'include',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        ...(!opts?.omitChatIds
          ? {
              vkChatIds:
                opts?.chatIdsOverride !== undefined ? opts.chatIdsOverride : vkNotifyChatIdsDraft,
            }
          : {}),
        ...(typeof opts?.vkNotifyNewOrdersOverride === 'boolean'
          ? { vkNotifyNewOrders: opts.vkNotifyNewOrdersOverride }
          : {}),
        ...(trimmedToken && !opts?.clearToken ? { vkCommunityToken: trimmedToken } : {}),
        ...(opts?.clearToken ? { clearToken: true } : {}),
      }),
    });
    if (res.status === 401) {
      handleUnauthorized();
      return false;
    }
    const data = (await res.json().catch(() => ({}))) as Parameters<
      typeof applyVkNotificationsPayload
    >[0] & { error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'Не удалось сохранить настройки уведомлений ВК');
    }
    applyVkNotificationsPayload(data);
    if (trimmedToken || opts?.clearToken) {
      setVkCommunityTokenInput('');
    }
    if (opts?.successMsg) {
      notify(opts.successMsg);
    }
    return true;
  };

  const handleSaveVkChatIdsOnly = async (quietOnEmpty = false) => {
    const trimmedDraft = vkNotifyChatIdsDraft.trim();
    if (quietOnEmpty && trimmedDraft === vkSavedChatIds.trim()) return;
    setVkIdsSaving(true);
    setVkNotifyChatsHint('');
    try {
      await saveVkNotificationsConfig({
        successMsg: quietOnEmpty ? undefined : 'ID получателей ВК сохранены на сервере',
      });
    } catch (err) {
      setVkNotifyChatsHint(err instanceof Error ? err.message : 'Не удалось сохранить ID ВК');
    } finally {
      setVkIdsSaving(false);
    }
  };

  const handleSaveVkCommunityTokenOnly = async () => {
    if (!vkCommunityTokenInput.trim()) return;
    setVkNotifyTokenSaving(true);
    setVkNotifyChatsHint('');
    try {
      await saveVkNotificationsConfig({
        omitChatIds: true,
        successMsg: 'Ключ сообщества ВК сохранён',
      });
    } catch (err) {
      setVkNotifyChatsHint(err instanceof Error ? err.message : 'Не удалось сохранить ключ ВК');
    } finally {
      setVkNotifyTokenSaving(false);
    }
  };

  const handleClearVkCommunityToken = async () => {
    setVkNotifyTokenSaving(true);
    setVkNotifyChatsHint('');
    try {
      await saveVkNotificationsConfig({
        clearToken: true,
        omitChatIds: true,
        successMsg: 'Сохранённый ключ сообщества ВК удалён',
      });
    } catch (err) {
      setVkNotifyChatsHint(err instanceof Error ? err.message : 'Не удалось удалить ключ ВК');
    } finally {
      setVkNotifyTokenSaving(false);
    }
  };

  const handleFindVkChats = async () => {
    setVkNotifyChatsLoading(true);
    setVkNotifyChatsHint('');
    try {
      if (vkCommunityTokenInput.trim()) {
        const savedOk = await saveVkNotificationsConfig({ omitChatIds: true });
        if (!savedOk) return;
      }
      const res = await fetch('/api/admin/vk-chats', {
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        configured?: boolean;
        recipients?: Array<{ id: string; label: string; kind: 'chat' | 'user'; canWrite?: boolean }>;
        hint?: string;
        error?: string;
      };
      if (!data.configured) {
        setVkDiscoveredChats([]);
        setVkNotifyChatsHint(
          data.error || 'Сначала вставьте ключ доступа сообщества ВК выше.',
        );
        return;
      }
      const list = Array.isArray(data.recipients) ? data.recipients : [];
      setVkDiscoveredChats(list);
      if (list.length === 0) {
        setVkNotifyChatsHint(
          data.error ||
            data.hint ||
            'Диалоги не найдены. Напишите любое сообщение в вашу группу ВК (или в беседу с @упоминанием группы), затем нажмите кнопку ещё раз.',
        );
      } else if (data.hint) {
        setVkNotifyChatsHint(data.hint);
      }
    } catch {
      setVkNotifyChatsHint('Не удалось получить список диалогов из ВКонтакте');
    } finally {
      setVkNotifyChatsLoading(false);
    }
  };

  const handleTestVkNotification = async (mode: 'test' | 'order' = 'test') => {
    setVkNotifyTesting(true);
    setVkNotifyChatsHint('');
    try {
      const idsChanged = vkNotifyChatIdsDraft.trim() !== vkSavedChatIds.trim();
      const shouldSyncEnable =
        settingsDraft.vkNotifyNewOrders && vkServerNotifyEnabled === false;
      if (vkCommunityTokenInput.trim() || idsChanged || shouldSyncEnable) {
        const savedOk = await saveVkNotificationsConfig({
          ...(shouldSyncEnable ? { vkNotifyNewOrdersOverride: true } : {}),
        });
        if (!savedOk) return;
      }
      const res = await fetch('/api/admin/vk-test', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ vkChatIds: vkNotifyChatIdsDraft, mode }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        sentTo?: number;
        total?: number;
        vkNotifyNewOrders?: boolean;
        diagnostics?: typeof vkDiagnostics;
        warning?: string;
        failed?: Array<{ peerId: string; error: string }>;
        error?: string;
      };
      if (typeof data.vkNotifyNewOrders === 'boolean') {
        setVkServerNotifyEnabled(data.vkNotifyNewOrders);
      }
      if (data.diagnostics !== undefined) {
        setVkDiagnostics(data.diagnostics);
      }
      if (!res.ok || !data.ok) {
        setVkNotifyChatsHint(data.error || 'Не удалось отправить тестовое сообщение в ВКонтакте');
        return;
      }
      if (data.warning) {
        setVkNotifyChatsHint(data.warning);
      }
      notify(
        mode === 'order'
          ? `Тест заказа отправлен в ВКонтакте (${data.sentTo || 1})`
          : `Тестовое сообщение отправлено в ВКонтакте (${data.sentTo || 1})`,
      );
    } catch (err) {
      setVkNotifyChatsHint(
        err instanceof Error ? err.message : 'Ошибка отправки тестового сообщения в ВКонтакте',
      );
    } finally {
      setVkNotifyTesting(false);
    }
  };

  // Broadcast (Telegram + MAX) state
  const [broadcastAudience, setBroadcastAudience] = useState<BroadcastAudiencePayload>({
    telegramCount: 0,
    maxCount: 0,
    totalCount: 0,
    adminTelegramCount: 0,
    adminMaxCount: 0,
    telegramConfigured: false,
    maxConfigured: false,
    history: [],
  });
  const [broadcastLoading, setBroadcastLoading] = useState(false);
  const [broadcastText, setBroadcastText] = useState('');
  const [broadcastImageUrl, setBroadcastImageUrl] = useState('');
  const [broadcastImageUploading, setBroadcastImageUploading] = useState(false);
  const [broadcastSendTg, setBroadcastSendTg] = useState(true);
  const [broadcastSendMax, setBroadcastSendMax] = useState(true);
  const [broadcastIncludeAdmins, setBroadcastIncludeAdmins] = useState(false);
  const [broadcastSending, setBroadcastSending] = useState(false);
  const [broadcastConfirmAll, setBroadcastConfirmAll] = useState(false);
  const [broadcastStatusNote, setBroadcastStatusNote] = useState('');

  const fetchBroadcastRecipients = useCallback(async (tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : adminTokenRef.current;
    setBroadcastLoading(true);
    try {
      const res = await fetch('/api/admin/broadcast/recipients', {
        credentials: 'include',
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data = (await res.json()) as BroadcastAudiencePayload;
      setBroadcastAudience(data);
    } catch {
      // Keep current broadcast audience
    } finally {
      setBroadcastLoading(false);
    }
  }, []);

  const handleUploadBroadcastImage = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBroadcastImageUploading(true);
    setBroadcastStatusNote('');
    try {
      const url = await uploadImageFile(file, adminTokenRef.current);
      setBroadcastImageUrl(url);
      notify('Изображение загружено для рассылки');
    } catch (err) {
      setBroadcastStatusNote(err instanceof Error ? err.message : 'Ошибка загрузки изображения');
    } finally {
      setBroadcastImageUploading(false);
      e.target.value = '';
    }
  };

  const handleSendBroadcast = async (mode: 'test' | 'all') => {
    setBroadcastSending(true);
    setBroadcastStatusNote('');
    setBroadcastConfirmAll(false);
    try {
      const res = await fetch('/api/admin/broadcast', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          text: broadcastText,
          imageUrl: broadcastImageUrl,
          channels: {
            telegram: broadcastSendTg,
            max: broadcastSendMax,
          },
          mode,
          includeAdmins: broadcastIncludeAdmins,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        telegram?: { targeted: number; sent: number; failed: number };
        max?: { targeted: number; sent: number; failed: number };
        history?: BroadcastHistoryItem[];
      };
      if (!res.ok || !data.ok) {
        setBroadcastStatusNote(data.error || 'Не удалось выполнить рассылку');
        return;
      }
      if (Array.isArray(data.history)) {
        setBroadcastAudience((prev) => ({ ...prev, history: data.history! }));
      }
      const parts: string[] = [];
      if (data.telegram && data.telegram.targeted > 0) {
        parts.push(`Telegram: ${data.telegram.sent} из ${data.telegram.targeted}`);
      }
      if (data.max && data.max.targeted > 0) {
        parts.push(`MAX: ${data.max.sent} из ${data.max.targeted}`);
      }
      const summary = parts.length > 0 ? parts.join(' · ') : 'Отправка завершена';
      const msg =
        mode === 'test'
          ? `Тест отправлен администраторам (${summary})`
          : `Рассылка выполнена (${summary})`;
      setBroadcastStatusNote(msg);
      notify(msg);
      if (mode === 'all') {
        void fetchBroadcastRecipients(adminTokenRef.current);
      }
    } catch {
      setBroadcastStatusNote('Ошибка соединения при отправке рассылки');
    } finally {
      setBroadcastSending(false);
    }
  };

  const applyStatsPreset = (preset: Exclude<StatsPreset, 'custom'>) => {
    setStatsPreset(preset);
    const range = getPresetRange(preset);
    setStatsFrom(range.from);
    setStatsTo(range.to);
  };

  const statsFilteredOrders = useMemo(() => {
    return orders.filter((order) => {
      const d = new Date(order.createdAt);
      if (Number.isNaN(d.getTime())) return true;
      const orderDay = toLocalDateStr(d);
      if (statsFrom && orderDay < statsFrom) return false;
      if (statsTo && orderDay > statsTo) return false;
      return true;
    });
  }, [orders, statsFrom, statsTo]);

  const orderStats = useMemo(() => {
    const totalCount = statsFilteredOrders.length;
    const cancelledOrders = statsFilteredOrders.filter((o) => o.status === 'Отменён');
    const validOrders = statsFilteredOrders.filter((o) => o.status !== 'Отменён');
    const doneCount = statsFilteredOrders.filter(
      (o) => o.status === 'Выполнен' || o.status === 'Завершён',
    ).length;
    const activeCount = validOrders.length - doneCount;
    const totalRevenue = validOrders.reduce((sum, o) => sum + o.total, 0);
    const averageCheck =
      validOrders.length > 0 ? Math.round(totalRevenue / validOrders.length) : 0;

    return {
      totalCount,
      validCount: validOrders.length,
      doneCount,
      activeCount,
      cancelledCount: cancelledOrders.length,
      totalRevenue,
      averageCheck,
    };
  }, [statsFilteredOrders]);

  const ordersByMoscowDateMap = useMemo(() => {
    const map = new Map<string, { valid: number; revenue: number }>();
    const mskFormatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Europe/Moscow',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    for (const order of orders) {
      if (order.status === 'Отменён') continue;
      const d = new Date(order.createdAt);
      if (Number.isNaN(d.getTime())) continue;
      const mskIso = mskFormatter.format(d);
      const prev = map.get(mskIso) || { valid: 0, revenue: 0 };
      prev.valid += 1;
      prev.revenue += Number(order.total) || 0;
      map.set(mskIso, prev);
    }
    return map;
  }, [orders]);

  // Check admin session status whenever modal opens
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setAuthLoading(true);
    setAuthError('');

    const currentToken = adminTokenRef.current;
    fetch('/api/admin/status', {
      credentials: 'include',
      headers: currentToken ? { Authorization: `Bearer ${currentToken}` } : undefined,
    })
      .then((res) => res.json())
      .then((data: { authenticated?: boolean; passwordConfigured?: boolean }) => {
        if (!active) return;
        const isAuthed = Boolean(data.authenticated);
        setAuthenticated(isAuthed);
        setPasswordConfigured(data.passwordConfigured !== false);
        if (isAuthed) {
          void onRefreshOrders(adminTokenRef.current);
          void fetchAdminAnalytics(
            statsRangeRef.current.from,
            statsRangeRef.current.to,
            adminTokenRef.current,
          );
          void fetchAdminContest(adminTokenRef.current);
          void fetchAdminVk(adminTokenRef.current);
          void fetchAdminMaxNotifications(adminTokenRef.current);
          void fetchAdminVkNotifications(adminTokenRef.current);
          void fetchBroadcastRecipients(adminTokenRef.current);
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthenticated(false);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    isOpen,
    onRefreshOrders,
    fetchAdminAnalytics,
    fetchAdminContest,
    fetchAdminVk,
    fetchAdminMaxNotifications,
    fetchAdminVkNotifications,
    fetchBroadcastRecipients,
  ]);

  // Keep orders, statistics, contest, and VK feed up to date when viewing active tabs
  useEffect(() => {
    if (!isOpen || !authenticated) return;
    if (tab === 'settings' && settingsSubTab === 'contest') {
      void fetchAdminContest(adminTokenRef.current);
      return;
    }
    if (tab === 'settings' && settingsSubTab === 'vk') {
      void fetchAdminVk(adminTokenRef.current);
      return;
    }
    if (tab === 'settings' && settingsSubTab === 'notifications') {
      void fetchAdminMaxNotifications(adminTokenRef.current);
      void fetchAdminVkNotifications(adminTokenRef.current);
      return;
    }
    if (tab === 'settings' && settingsSubTab === 'broadcast') {
      void fetchBroadcastRecipients(adminTokenRef.current);
      return;
    }
    if (tab !== 'orders' && tab !== 'stats') return;
    void onRefreshOrders(adminTokenRef.current);
    if (tab === 'stats') {
      void fetchAdminAnalytics(statsRangeRef.current.from, statsRangeRef.current.to);
    }
    const timer = window.setInterval(() => {
      void onRefreshOrders(adminTokenRef.current);
      if (tab === 'stats') {
        void fetchAdminAnalytics(statsRangeRef.current.from, statsRangeRef.current.to);
      }
    }, 6000);
    return () => window.clearInterval(timer);
  }, [
    isOpen,
    authenticated,
    tab,
    settingsSubTab,
    onRefreshOrders,
    fetchAdminAnalytics,
    fetchAdminContest,
    fetchAdminVk,
    fetchAdminMaxNotifications,
    fetchAdminVkNotifications,
    fetchBroadcastRecipients,
  ]);

  // Refresh visit analytics immediately when stats date filter changes
  useEffect(() => {
    if (!isOpen || !authenticated || tab !== 'stats') return;
    void fetchAdminAnalytics(statsFrom, statsTo);
  }, [isOpen, authenticated, tab, statsFrom, statsTo, fetchAdminAnalytics]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isDetailedStatsOpen) setIsDetailedStatsOpen(false);
        else if (editingProduct) setEditingProduct(null);
        else if (editingCategory) setEditingCategory(null);
        else if (editingSlide) setEditingSlide(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, isDetailedStatsOpen, editingProduct, editingCategory, editingSlide, onClose]);

  const filteredProducts = useMemo(() => {
    const q = normalizeSearchText(search);
    return products.filter((p) => {
      const catOk = catFilter === 'all' || p.categoryId === catFilter;
      const qOk =
        !q ||
        normalizeSearchText(p.name).includes(q) ||
        normalizeSearchText(p.categoryName).includes(q) ||
        (p.subcategory && normalizeSearchText(p.subcategory).includes(q));
      return catOk && qOk;
    });
  }, [products, search, catFilter]);

  if (!isOpen) return null;

  const notify = (msg: string) => {
    setErrorMessage('');
    setStatusMessage(msg);
    window.setTimeout(() => setStatusMessage(''), 3000);
  };

  const getAuthHeaders = (extra?: Record<string, string>): Record<string, string> => ({
    ...(extra || {}),
    ...(adminTokenRef.current ? { Authorization: `Bearer ${adminTokenRef.current}` } : {}),
  });

  const handleManualOrdersRefresh = async () => {
    setRefreshingOrders(true);
    try {
      await Promise.all([
        onRefreshOrders(adminTokenRef.current),
        fetchAdminAnalytics(statsFrom, statsTo, adminTokenRef.current),
      ]);
      notify('Данные и аналитика обновлены');
    } finally {
      setRefreshingOrders(false);
    }
  };

  const handleUnauthorized = () => {
    onAdminTokenChange?.(null);
    setAuthenticated(false);
    setAuthError('Сессия истекла. Войдите снова.');
  };

  const handleAuthSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');

    const trimmed = passwordInput.trim();
    if (!passwordConfigured) {
      if (trimmed.length < 4) {
        setAuthError('Придумайте пароль длиной минимум 4 символа');
        return;
      }
      if (trimmed !== passwordConfirm.trim()) {
        setAuthError('Пароли не совпадают');
        return;
      }
    } else if (!trimmed) {
      setAuthError('Введите пароль владельца');
      return;
    }

    setAuthSubmitting(true);
    try {
      const endpoint = passwordConfigured ? '/api/admin/login' : '/api/admin/setup';
      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: trimmed }),
      });
      const data = (await res.json()) as { ok?: boolean; token?: string; error?: string };
      if (!res.ok) {
        setAuthError(data.error || 'Не удалось выполнить вход');
        return;
      }
      const nextToken = data.token || null;
      adminTokenRef.current = nextToken;
      onAdminTokenChange?.(nextToken);
      setAuthenticated(true);
      setPasswordConfigured(true);
      setPasswordInput('');
      setPasswordConfirm('');
      await Promise.all([
        onRefreshOrders(nextToken),
        fetchAdminAnalytics(statsRangeRef.current.from, statsRangeRef.current.to, nextToken),
        fetchAdminContest(nextToken),
        fetchAdminVk(nextToken),
        fetchAdminMaxNotifications(nextToken),
        fetchAdminVkNotifications(nextToken),
      ]);
    } catch {
      setAuthError('Ошибка соединения с сервером');
    } finally {
      setAuthSubmitting(false);
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/logout', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
    } finally {
      adminTokenRef.current = null;
      onAdminTokenChange?.(null);
      setAuthenticated(false);
      setEditingProduct(null);
      setEditingCategory(null);
      setEditingSlide(null);
    }
  };

  const handleProductPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !editingProduct) return;
    setSaving(true);
    setErrorMessage('');
    try {
      const url = await uploadImageFile(file, adminTokenRef.current);
      setEditingProduct({ ...editingProduct, image: url });
      notify('Фотография загружена');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      input.value = '';
      setSaving(false);
    }
  };

  const handleCategoryPhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !editingCategory) return;
    setSaving(true);
    setErrorMessage('');
    try {
      const url = await uploadImageFile(file, adminTokenRef.current);
      setEditingCategory({ ...editingCategory, image: url });
      notify('Фотография категории загружена');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      input.value = '';
      setSaving(false);
    }
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingProduct?.name?.trim()) {
      setErrorMessage('Введите название товара');
      return;
    }
    setSaving(true);
    setErrorMessage('');
    try {
      const cleanedVariants: ProductVariant[] = (editingProduct.variants || [])
        .map((v, idx) => ({
          id: v.id || `var_${Date.now()}_${idx}`,
          label: (v.label || '').trim(),
          price: Math.max(0, Math.round(Number(v.price) || 0)),
        }))
        .filter((v) => v.label.length > 0);

      const basePrice =
        cleanedVariants.length > 0
          ? Math.min(...cleanedVariants.map((v) => v.price))
          : Math.max(0, Math.round(Number(editingProduct.price) || 0));

      const payload = {
        name: editingProduct.name.trim(),
        categoryId: editingProduct.categoryId || categories[0]?.id,
        subcategory: editingProduct.subcategory?.trim() || '',
        price: basePrice,
        unit: editingProduct.unit || 'кг',
        minOrder: Number(editingProduct.minOrder) || 0.5,
        description: editingProduct.description || '',
        image: editingProduct.image || '/assets/piknik/bgm.webp',
        inStock: editingProduct.inStock !== false,
        isHit: Boolean(editingProduct.isHit),
        isNew: Boolean(editingProduct.isNew),
        variants: cleanedVariants,
      };

      const url = isNewProduct
        ? '/api/products'
        : `/api/products/${encodeURIComponent(editingProduct.id || '')}`;
      const method = isNewProduct ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить товар');
      }
      await onRefreshStore();
      setEditingProduct(null);
      notify(isNewProduct ? 'Товар добавлен' : 'Изменения сохранены');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось удалить товар');
      await onRefreshStore();
      notify(`Товар «${product.name}» удалён`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggleStock = async (product: Product) => {
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ inStock: !product.inStock }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      await onRefreshStore();
    } catch {
      setErrorMessage('Не удалось обновить статус наличия');
    }
  };

  const handleQuickChangeCategory = async (product: Product, categoryId: string) => {
    if (!categoryId || categoryId === product.categoryId) return;
    try {
      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ categoryId }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось изменить категорию');
      await onRefreshStore();
      notify(`Категория «${product.name}» обновлена`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Не удалось изменить категорию');
    }
  };

  const handleSaveInlinePrice = async (product: Product) => {
    setSavingInlineId(product.id);
    setErrorMessage('');
    try {
      const bodyPayload: Record<string, unknown> = {};
      if (product.variants && product.variants.length > 0) {
        const draftMap = inlineVariantPrices[product.id] || {};
        const nextVariants = product.variants.map((v) => {
          const raw = draftMap[v.id];
          const parsed = raw !== undefined ? Math.max(0, Math.round(Number(raw) || 0)) : v.price;
          return { ...v, price: parsed };
        });
        bodyPayload.variants = nextVariants;
        bodyPayload.price = Math.min(...nextVariants.map((v) => v.price));
      } else {
        const raw = inlinePrices[product.id];
        if (raw === undefined) {
          setSavingInlineId(null);
          return;
        }
        bodyPayload.price = Math.max(0, Math.round(Number(raw) || 0));
      }

      const res = await fetch(`/api/products/${encodeURIComponent(product.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(bodyPayload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось обновить цену');

      await onRefreshStore();
      setInlinePrices((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      setInlineVariantPrices((prev) => {
        const next = { ...prev };
        delete next[product.id];
        return next;
      });
      notify(`Цена «${product.name}» обновлена`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка обновления цены');
    } finally {
      setSavingInlineId(null);
    }
  };

  const handleSaveCategory = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingCategory?.name?.trim()) {
      setErrorMessage('Введите название категории');
      return;
    }
    setSaving(true);
    setErrorMessage('');
    try {
      const payload = {
        name: editingCategory.name.trim(),
        subtitle: editingCategory.subtitle?.trim() || '',
        image: editingCategory.image?.trim() || '/assets/piknik/bgm.webp',
        order: Number(editingCategory.order) || categories.length + 1,
      };
      const url = isNewCategory
        ? '/api/categories'
        : `/api/categories/${encodeURIComponent(editingCategory.id || '')}`;
      const method = isNewCategory ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить категорию');
      }
      await onRefreshStore();
      setEditingCategory(null);
      notify(isNewCategory ? 'Категория добавлена' : 'Категория обновлена');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteCategory = async (category: Category) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/categories/${encodeURIComponent(category.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось удалить категорию');
      await onRefreshStore();
      notify(`Категория «${category.name}» удалена`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setSaving(false);
    }
  };

  const sortedHeroSlides = useMemo(
    () => [...heroSlides].sort((a, b) => a.order - b.order),
    [heroSlides],
  );

  const handleSlidePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !editingSlide) return;
    setSaving(true);
    setErrorMessage('');
    try {
      const url = await uploadImageFile(file, adminTokenRef.current);
      setEditingSlide({ ...editingSlide, image: url });
      notify('Изображение слайда загружено');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      input.value = '';
      setSaving(false);
    }
  };

  const handleSaveSlide = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingSlide?.title?.trim()) {
      setErrorMessage('Введите заголовок слайда');
      return;
    }
    setSaving(true);
    setErrorMessage('');
    try {
      const payload: Partial<HeroSlide> = {
        enabled: editingSlide.enabled !== false,
        order: Number(editingSlide.order) || sortedHeroSlides.length + 1,
        eyebrow: editingSlide.eyebrow?.trim() || 'Магазин «Пикник»',
        title: editingSlide.title.trim(),
        subtitle: editingSlide.subtitle?.trim() || '',
        location: editingSlide.location?.trim() || '',
        image: editingSlide.image?.trim() || 'preset:meat',
        imageLayout: editingSlide.imageLayout === 'poster' ? 'poster' : 'backdrop',
        actionType: editingSlide.actionType || 'none',
        actionValue: editingSlide.actionValue?.trim() || '',
        ctaLabel: editingSlide.ctaLabel?.trim() || '',
        secondaryLabel: editingSlide.secondaryLabel?.trim() || '',
      };
      const url = isNewSlide
        ? '/api/hero-slides'
        : `/api/hero-slides/${encodeURIComponent(editingSlide.id || '')}`;
      const method = isNewSlide ? 'POST' : 'PUT';

      const res = await fetch(url, {
        method,
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(payload),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить слайд');
      }
      await onRefreshStore();
      setEditingSlide(null);
      notify(isNewSlide ? 'Слайд добавлен на главную' : 'Слайд обновлён');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения слайда');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleSlideEnabled = async (slide: HeroSlide) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/hero-slides/${encodeURIComponent(slide.id)}`, {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ enabled: !slide.enabled }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось обновить слайд');
      await onRefreshStore();
      notify(!slide.enabled ? `Слайд «${slide.title}» включён` : `Слайд «${slide.title}» скрыт`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка обновления слайда');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveSlide = async (slideId: string, direction: 'up' | 'down') => {
    const idx = sortedHeroSlides.findIndex((s) => s.id === slideId);
    if (idx === -1) return;
    const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
    if (swapIdx < 0 || swapIdx >= sortedHeroSlides.length) return;
    const reordered = [...sortedHeroSlides];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(swapIdx, 0, moved);

    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/hero-slides/reorder', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ orderedIds: reordered.map((s) => s.id) }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось изменить порядок слайдов');
      await onRefreshStore();
      notify('Порядок слайдов сохранён');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сортировки слайдов');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteSlide = async (slide: HeroSlide) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch(`/api/hero-slides/${encodeURIComponent(slide.id)}`, {
        method: 'DELETE',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось удалить слайд');
      setConfirmDeleteSlideId(null);
      await onRefreshStore();
      notify(`Слайд «${slide.title}» удалён`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка удаления слайда');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncCategorySlides = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/hero-slides/sync-categories', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось синхронизировать категории');
      const data = (await res.json()) as { addedCount?: number };
      await onRefreshStore();
      notify(
        data.addedCount
          ? `Добавлено слайдов категорий: ${data.addedCount}`
          : 'Все категории уже есть в слайдах',
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка синхронизации слайдов');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: Order['status']) => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ status }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok) {
        await onRefreshOrders(adminTokenRef.current);
        notify(`Статус заказа изменён на «${status}»`);
      }
    } catch {
      setErrorMessage('Не удалось обновить статус заказа');
    }
  };

  const handleUpdateOrderTotal = async (orderId: string, newTotal: number) => {
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: 'PATCH',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ total: newTotal }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (res.ok) {
        await onRefreshOrders(adminTokenRef.current);
        notify(`Сумма заказа обновлена: ${newTotal} ₽`);
        setEditingOrderTotalId(null);
      }
    } catch {
      setErrorMessage('Не удалось обновить сумму заказа');
    }
  };

  const handleSaveSettings = async (
    nextSettings: StoreSettings,
    customSuccessMessage?: string,
  ) => {
    const normalized = normalizeStoreSettings(nextSettings);
    setSettingsDraft(normalized);
    setSlotsDraftText(normalized.deliverySlots.join('\n'));
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/settings', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify(normalized),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить настройки');
      }
      await Promise.all([onRefreshStore(), fetchAdminVkNotifications()]);
      notify(customSuccessMessage || 'Настройки магазина сохранены');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения настроек');
    } finally {
      setSaving(false);
    }
  };

  const handleSendDailyTelegramReport = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/telegram-daily-report', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось отправить отчёт за день');
      }
      notify('Итоговый отчёт за сегодня отправлен');
      void fetchAdminAnalytics(statsFrom, statsTo);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка отправки отчёта');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContest = async (nextConfig: ContestConfig, customSuccessMsg?: string) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/contest', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          enabled: nextConfig.enabled,
          title: nextConfig.title,
          prizeDescription: nextConfig.prizeDescription,
          startDate: nextConfig.startDate,
          endDate: nextConfig.endDate,
          winnersCount: nextConfig.winnersCount,
          minOrderTotal: nextConfig.minOrderTotal,
          ticketMode: nextConfig.ticketMode,
          ticketStepAmount: nextConfig.ticketStepAmount,
          showPublicWinners: nextConfig.showPublicWinners,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить настройки розыгрыша');
      }
      const data = (await res.json()) as AdminContestPayload;
      applyContestPayload(data);
      await onRefreshStore();
      notify(customSuccessMsg || 'Настройки розыгрыша сохранены');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения розыгрыша');
    } finally {
      setSaving(false);
    }
  };

  const handleRunContestDraw = async () => {
    if (!contestDraft) return;
    setContestDrawing(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/contest/draw', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          title: contestDraft.title,
          startDate: contestDraft.startDate,
          endDate: contestDraft.endDate,
          winnersCount: contestDraft.winnersCount,
          minOrderTotal: contestDraft.minOrderTotal,
          ticketMode: contestDraft.ticketMode,
          ticketStepAmount: contestDraft.ticketStepAmount,
          sendToTelegram: contestSendTelegramOnDraw,
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as AdminContestPayload & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'Не удалось провести розыгрыш');
      }
      applyContestPayload(data);
      setConfirmResetDraw(false);
      await onRefreshStore();
      const count = data.contest.lastDraw?.winners.length || 0;
      const tgNote =
        contestSendTelegramOnDraw && (data.telegramSentTo || 0) > 0
          ? ' и отправлены в Telegram'
          : '';
      notify(`Победители выбраны (${count})${tgNote}`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка проведения розыгрыша');
    } finally {
      setContestDrawing(false);
    }
  };

  const handleResetContestDraw = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/contest/reset-draw', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        throw new Error('Не удалось сбросить результат розыгрыша');
      }
      const data = (await res.json()) as AdminContestPayload;
      applyContestPayload(data);
      setConfirmResetDraw(false);
      await onRefreshStore();
      notify('Текущий результат розыгрыша сброшен');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сброса результата');
    } finally {
      setSaving(false);
    }
  };

  const handleSendContestToTelegram = async () => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/contest/notify-telegram', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; sentTo?: number; error?: string };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Не удалось отправить итоги в Telegram');
      }
      notify('Итоги розыгрыша отправлены в Telegram');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка отправки в Telegram');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveVk = async (
    nextConfig: VkFeedConfig,
    opts?: { customMsg?: string; clearToken?: boolean },
  ) => {
    setSaving(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/vk', {
        method: 'PUT',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          ...nextConfig,
          ...(vkTokenInput.trim() ? { vkServiceToken: vkTokenInput.trim() } : {}),
          ...(opts?.clearToken ? { clearToken: true } : {}),
        }),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error || 'Не удалось сохранить настройки ВКонтакте');
      }
      const data = (await res.json()) as AdminVkPayload;
      applyVkPayload(data);
      setVkTokenInput('');
      if (onRefreshVk) await onRefreshVk();
      notify(opts?.customMsg || 'Настройки ленты ВКонтакте сохранены');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка сохранения настроек ВКонтакте');
    } finally {
      setSaving(false);
    }
  };

  const handleRefreshVkPostsNow = async () => {
    setVkLoading(true);
    setErrorMessage('');
    try {
      const res = await fetch('/api/admin/vk/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders(),
      });
      if (res.status === 401) {
        handleUnauthorized();
        return;
      }
      if (!res.ok) throw new Error('Не удалось обновить посты ВКонтакте');
      const data = (await res.json()) as AdminVkPayload;
      applyVkPayload(data);
      if (onRefreshVk) await onRefreshVk();
      notify('Посты ВКонтакте обновлены');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка обновления ленты ВК');
    } finally {
      setVkLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-[3px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
      onClick={onClose}
    >
      <div
        className={`bg-[#121313] text-white border border-white/15 rounded-2xl w-full flex flex-col shadow-2xl overflow-hidden ${
          authenticated ? 'max-w-5xl h-[92vh]' : 'max-w-md'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top bar */}
        <div className="px-4 sm:px-6 py-4 bg-[#0C0D0D] text-white flex items-center justify-between gap-4 border-b border-white/10">
          <div className="min-w-0">
            <h2
              id="admin-modal-title"
              className="font-display text-lg sm:text-xl font-semibold text-[#FACC15] truncate"
            >
              Панель управления «Пикник»
            </h2>
            <p className="text-xs text-white/60 mt-0.5 truncate">
              {authenticated
                ? 'Редактирование категорий, цен, фотографий и обработка заказов'
                : 'Доступ только для владельца магазина'}
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {authenticated && (
              <button
                type="button"
                onClick={handleLogout}
                title="Выйти из панели управления"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[36px] rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/75 hover:border-[#FACC15]/60 hover:text-[#FACC15] transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Выйти</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Закрыть панель управления"
              className="w-10 h-10 -mr-2 flex items-center justify-center rounded-lg text-white/75 hover:bg-white/10 hover:text-white cursor-pointer shrink-0"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Owner Auth Gate */}
        {authLoading ? (
          <div className="p-10 text-center text-sm text-white/65 bg-[#121313]">
            Проверка доступа...
          </div>
        ) : !authenticated ? (
          <form onSubmit={handleAuthSubmit} className="p-6 space-y-4 bg-[#121313]">
            <div className="flex items-center gap-3 p-3.5 rounded-xl bg-[#171918] border border-white/10">
              <div className="w-10 h-10 rounded-lg bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
                <Lock className="w-5 h-5" />
              </div>
              <div className="text-xs text-white/75 leading-relaxed">
                {passwordConfigured
                  ? 'Введите пароль владельца, чтобы управлять ценами, товарами и заказами.'
                  : 'Первичная настройка: придумайте пароль владельца для защиты панели управления.'}
              </div>
            </div>

            <div>
              <label
                htmlFor="admin-password"
                className="block text-xs font-medium text-white/75 mb-1.5"
              >
                {passwordConfigured ? 'Пароль владельца' : 'Новый пароль (от 4 символов)'}
              </label>
              <div className="relative">
                <input
                  id="admin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoFocus
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 pl-3.5 pr-11 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-white/55 hover:text-white cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {!passwordConfigured && (
              <div>
                <label
                  htmlFor="admin-password-confirm"
                  className="block text-xs font-medium text-white/75 mb-1.5"
                >
                  Повторите пароль
                </label>
                <input
                  id="admin-password-confirm"
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={passwordConfirm}
                  onChange={(e) => setPasswordConfirm(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-11 px-3.5 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            )}

            {authError && (
              <p className="text-xs text-red-400 font-medium" role="alert">
                {authError}
              </p>
            )}

            <button
              type="submit"
              disabled={authSubmitting}
              className="w-full h-11 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {authSubmitting
                ? 'Вход...'
                : passwordConfigured
                  ? 'Войти в админ-панель'
                  : 'Сохранить пароль и войти'}
            </button>
          </form>
        ) : (
          <>
            {/* Navigation tabs */}
            <div className="px-4 sm:px-6 pt-3 pb-0 bg-[#0C0D0D] border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1 overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => setTab('products')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'products'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <Package className="w-4 h-4" />
                  <span>Товары ({products.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('categories')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'categories'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <FolderOpen className="w-4 h-4" />
                  <span>Категории ({categories.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('slides')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'slides'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <Images className="w-4 h-4" />
                  <span>Слайды ({heroSlides.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('orders')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'orders'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <ClipboardList className="w-4 h-4" />
                  <span>Заказы ({orders.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('stats')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'stats'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <BarChart3 className="w-4 h-4" />
                  <span>Статистика</span>
                </button>
                <button
                  type="button"
                  onClick={() => setTab('settings')}
                  className={`inline-flex items-center gap-2 px-3 sm:px-4 py-2.5 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    tab === 'settings'
                      ? 'border-[#FACC15] text-[#FACC15]'
                      : 'border-transparent text-white/65 hover:text-white'
                  }`}
                >
                  <Settings className="w-4 h-4" />
                  <span>Настройки</span>
                  {settingsDraft.ordersPaused && (
                    <PauseCircle className="w-3.5 h-3.5 text-amber-400" aria-label="Пауза" />
                  )}
                </button>
              </div>

              {statusMessage && (
                <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#FACC15] pb-2">
                  <Check className="w-3.5 h-3.5" />
                  <span>{statusMessage}</span>
                </div>
              )}
              {errorMessage && (
                <div className="text-xs font-medium text-red-400 pb-2">{errorMessage}</div>
              )}
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto p-4 sm:p-6 bg-[#121313]">
              {tab === 'products' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                    <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                      <div className="relative flex-1 max-w-xs">
                        <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={search}
                          onChange={(e) => setSearch(e.target.value)}
                          placeholder="Поиск товара..."
                          className="w-full h-10 pl-9 pr-3 rounded-lg border border-white/15 bg-[#171918] text-sm text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                        />
                      </div>
                      <select
                        value={catFilter}
                        onChange={(e) => setCatFilter(e.target.value)}
                        className="h-10 px-3 rounded-lg border border-white/15 bg-[#171918] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                      >
                        <option value="all">Все категории</option>
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIsNewProduct(true);
                        setEditingProduct({
                          name: '',
                          categoryId: categories[0]?.id || '19216',
                          subcategory: '',
                          price: 500,
                          unit: 'кг',
                          minOrder: 0.5,
                          description: '',
                          image: '/assets/piknik/bgm.webp',
                          inStock: true,
                          isHit: false,
                          isNew: false,
                        });
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Добавить товар</span>
                    </button>
                  </div>

                  {filteredProducts.length === 0 ? (
                    <div className="py-12 text-center text-sm text-white/60 border border-white/10 rounded-xl bg-[#171918]">
                      По вашему запросу товары не найдены.
                    </div>
                  ) : (
                    <>
                      {/* Mobile & Tablet Card View (no horizontal clipping) */}
                      <div className="lg:hidden space-y-3">
                        {filteredProducts.map((p) => (
                          <div
                            key={p.id}
                            className="border border-white/10 rounded-xl p-4 bg-[#171918] space-y-3"
                          >
                            <div className="flex items-start gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  setIsNewProduct(false);
                                  setEditingProduct({ ...p });
                                }}
                                title="Изменить фото и параметры товара"
                                className="relative w-16 h-16 rounded-lg overflow-hidden bg-[#0C0D0D] shrink-0 border border-white/15 hover:border-[#FACC15] group cursor-pointer"
                              >
                                <ResilientImage
                                  src={p.image}
                                  alt={p.name}
                                  className="w-full h-full object-cover"
                                />
                                <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                  <Pencil className="w-4 h-4 text-[#FACC15]" />
                                </span>
                              </button>
                              <div className="flex-1 min-w-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setIsNewProduct(false);
                                    setEditingProduct({ ...p });
                                  }}
                                  className="text-left font-medium text-white hover:text-[#FACC15] transition-colors line-clamp-2 cursor-pointer"
                                >
                                  {p.name}
                                </button>
                                <div className="text-xs text-white/55 tabular-nums mt-0.5">
                                  мин. {formatQuantity(p.minOrder, p.unit)}
                                  {p.subcategory ? ` · ${p.subcategory}` : ''}
                                  {p.tag ? ` · ${p.tag}` : ''}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleQuickToggleStock(p)}
                                className={`text-xs font-medium px-2.5 py-1 rounded cursor-pointer border shrink-0 ${
                                  p.inStock
                                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                    : 'bg-white/5 text-white/55 border-white/15'
                                }`}
                              >
                                {p.inStock ? 'Активен' : 'Скрыт'}
                              </button>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                              <div>
                                <label className="block text-[11px] text-white/55 mb-1">
                                  Категория
                                </label>
                                <select
                                  value={p.categoryId}
                                  onChange={(e) =>
                                    void handleQuickChangeCategory(p, e.target.value)
                                  }
                                  aria-label={`Категория ${p.name}`}
                                  className="w-full h-9 px-2.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15] cursor-pointer"
                                >
                                  {categories.map((c) => (
                                    <option key={c.id} value={c.id}>
                                      {c.name}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="block text-[11px] text-white/55 mb-1">
                                  Цена
                                </label>
                                {p.variants && p.variants.length > 0 ? (
                                  <div className="space-y-1.5">
                                    {p.variants.map((v) => {
                                      const draftVal =
                                        inlineVariantPrices[p.id]?.[v.id] ?? String(v.price);
                                      const isChanged =
                                        inlineVariantPrices[p.id]?.[v.id] !== undefined &&
                                        Number(draftVal) !== v.price;
                                      return (
                                        <div
                                          key={v.id}
                                          className="flex items-center justify-between gap-2 text-xs"
                                        >
                                          <span className="text-white/75 font-medium">
                                            {v.label}:
                                          </span>
                                          <div className="flex items-center gap-1">
                                            <input
                                              type="number"
                                              min={0}
                                              step={1}
                                              aria-label={`Цена ${p.name} (${v.label})`}
                                              value={draftVal}
                                              onChange={(e) => {
                                                const val = e.target.value;
                                                setInlineVariantPrices((prev) => ({
                                                  ...prev,
                                                  [p.id]: { ...(prev[p.id] || {}), [v.id]: val },
                                                }));
                                              }}
                                              onKeyDown={(e) => {
                                                if (e.key === 'Enter') {
                                                  e.preventDefault();
                                                  void handleSaveInlinePrice(p);
                                                }
                                              }}
                                              className={`w-20 h-8 px-2 rounded border text-xs font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FACC15] ${
                                                isChanged
                                                  ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                                                  : 'border-white/15 bg-[#0C0D0D] text-white'
                                              }`}
                                            />
                                            <span className="text-white/55">₽</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                    {inlineVariantPrices[p.id] &&
                                      p.variants.some(
                                        (v) =>
                                          inlineVariantPrices[p.id]?.[v.id] !== undefined &&
                                          Number(inlineVariantPrices[p.id][v.id]) !== v.price,
                                      ) && (
                                        <button
                                          type="button"
                                          disabled={savingInlineId === p.id}
                                          onClick={() => void handleSaveInlinePrice(p)}
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FACC15] text-[#0C0D0D] text-[11px] font-semibold hover:bg-[#EAB308] cursor-pointer"
                                        >
                                          <Check className="w-3 h-3" />
                                          <span>Сохранить цены</span>
                                        </button>
                                      )}
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1.5">
                                    <input
                                      type="number"
                                      min={0}
                                      step={1}
                                      aria-label={`Цена ${p.name}`}
                                      value={inlinePrices[p.id] ?? String(p.price)}
                                      onChange={(e) =>
                                        setInlinePrices((prev) => ({
                                          ...prev,
                                          [p.id]: e.target.value,
                                        }))
                                      }
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') {
                                          e.preventDefault();
                                          void handleSaveInlinePrice(p);
                                        }
                                      }}
                                      className={`w-24 h-9 px-2.5 rounded border text-sm font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FACC15] ${
                                        inlinePrices[p.id] !== undefined &&
                                        Number(inlinePrices[p.id]) !== p.price
                                          ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                                          : 'border-white/15 bg-[#0C0D0D] text-white'
                                      }`}
                                    />
                                    <span className="text-xs text-white/55">₽ / {p.unit}</span>
                                    {inlinePrices[p.id] !== undefined &&
                                      Number(inlinePrices[p.id]) !== p.price && (
                                        <button
                                          type="button"
                                          disabled={savingInlineId === p.id}
                                          onClick={() => void handleSaveInlinePrice(p)}
                                          title="Сохранить новую цену"
                                          aria-label={`Сохранить цену ${p.name}`}
                                          className="w-9 h-9 inline-flex items-center justify-center rounded bg-[#FACC15] text-[#0C0D0D] hover:bg-[#EAB308] cursor-pointer shrink-0"
                                        >
                                          <Check className="w-4 h-4" />
                                        </button>
                                      )}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                              <button
                                type="button"
                                onClick={() => {
                                  setIsNewProduct(false);
                                  setEditingProduct({ ...p });
                                }}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" />
                                <span>Изменить (фото, категория)</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p)}
                                aria-label={`Удалить ${p.name}`}
                                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-red-400 hover:bg-red-500/15 hover:border-red-400/50 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Удалить</span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Desktop Compact Table View (fits 100% inside max-w-5xl, no horizontal overflow) */}
                      <div className="hidden lg:block border border-white/10 rounded-xl overflow-hidden bg-[#171918]">
                        <table className="w-full text-left border-collapse text-sm">
                          <thead className="bg-[#0C0D0D] text-xs text-white/60 border-b border-white/10">
                            <tr>
                              <th className="py-3 px-3.5 font-medium">Товар</th>
                              <th className="py-3 px-3 font-medium w-44">Категория</th>
                              <th className="py-3 px-3 font-medium w-52">Цена</th>
                              <th className="py-3 px-3 font-medium w-24">Статус</th>
                              <th className="py-3 px-3.5 font-medium text-right w-40">Действия</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-white/10">
                            {filteredProducts.map((p) => (
                              <tr key={p.id} className="hover:bg-white/[0.03]">
                                <td className="py-3 px-3.5">
                                  <div className="flex items-center gap-3 min-w-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIsNewProduct(false);
                                        setEditingProduct({ ...p });
                                      }}
                                      title="Изменить фото и товар"
                                      className="relative w-11 h-11 rounded-lg overflow-hidden bg-[#0C0D0D] shrink-0 border border-white/15 hover:border-[#FACC15] group cursor-pointer"
                                    >
                                      <ResilientImage
                                        src={p.image}
                                        alt={p.name}
                                        className="w-full h-full object-cover"
                                      />
                                      <span className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity">
                                        <Pencil className="w-3.5 h-3.5 text-[#FACC15]" />
                                      </span>
                                    </button>
                                    <div className="min-w-0">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setIsNewProduct(false);
                                          setEditingProduct({ ...p });
                                        }}
                                        className="text-left font-medium text-white hover:text-[#FACC15] transition-colors truncate block max-w-[220px] cursor-pointer"
                                        title={p.name}
                                      >
                                        {p.name}
                                      </button>
                                      <div className="text-xs text-white/55 tabular-nums truncate max-w-[220px]">
                                        мин. {formatQuantity(p.minOrder, p.unit)}
                                        {p.subcategory ? ` · ${p.subcategory}` : ''}
                                        {p.tag ? ` · ${p.tag}` : ''}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <select
                                    value={p.categoryId}
                                    onChange={(e) =>
                                      void handleQuickChangeCategory(p, e.target.value)
                                    }
                                    aria-label={`Категория ${p.name}`}
                                    className="w-full h-8 px-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white/90 focus:outline-none focus:ring-2 focus:ring-[#FACC15] cursor-pointer"
                                  >
                                    {categories.map((c) => (
                                      <option key={c.id} value={c.id}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="py-3 px-3 font-semibold text-white tabular-nums">
                                  {p.variants && p.variants.length > 0 ? (
                                    <div className="space-y-1.5">
                                      {p.variants.map((v) => {
                                        const draftVal =
                                          inlineVariantPrices[p.id]?.[v.id] ?? String(v.price);
                                        const isChanged =
                                          inlineVariantPrices[p.id]?.[v.id] !== undefined &&
                                          Number(draftVal) !== v.price;
                                        return (
                                          <div
                                            key={v.id}
                                            className="flex items-center justify-between gap-1.5 text-xs"
                                          >
                                            <span className="text-white/70 font-medium whitespace-nowrap">
                                              {v.label}:
                                            </span>
                                            <div className="flex items-center gap-1">
                                              <input
                                                type="number"
                                                min={0}
                                                step={1}
                                                aria-label={`Цена ${p.name} (${v.label})`}
                                                value={draftVal}
                                                onChange={(e) => {
                                                  const val = e.target.value;
                                                  setInlineVariantPrices((prev) => ({
                                                    ...prev,
                                                    [p.id]: {
                                                      ...(prev[p.id] || {}),
                                                      [v.id]: val,
                                                    },
                                                  }));
                                                }}
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    void handleSaveInlinePrice(p);
                                                  }
                                                }}
                                                className={`w-18 h-8 px-2 rounded border text-xs font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FACC15] ${
                                                  isChanged
                                                    ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                                                    : 'border-white/15 bg-[#0C0D0D] text-white'
                                                }`}
                                              />
                                              <span className="text-white/55">₽</span>
                                            </div>
                                          </div>
                                        );
                                      })}
                                      {inlineVariantPrices[p.id] &&
                                        p.variants.some(
                                          (v) =>
                                            inlineVariantPrices[p.id]?.[v.id] !== undefined &&
                                            Number(inlineVariantPrices[p.id][v.id]) !== v.price,
                                        ) && (
                                          <button
                                            type="button"
                                            disabled={savingInlineId === p.id}
                                            onClick={() => void handleSaveInlinePrice(p)}
                                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#FACC15] text-[#0C0D0D] text-[11px] font-semibold hover:bg-[#EAB308] cursor-pointer"
                                          >
                                            <Check className="w-3 h-3" />
                                            <span>Сохранить цены</span>
                                          </button>
                                        )}
                                    </div>
                                  ) : (
                                    <div className="flex items-center gap-1.5 whitespace-nowrap">
                                      <input
                                        type="number"
                                        min={0}
                                        step={1}
                                        aria-label={`Цена ${p.name}`}
                                        value={inlinePrices[p.id] ?? String(p.price)}
                                        onChange={(e) =>
                                          setInlinePrices((prev) => ({
                                            ...prev,
                                            [p.id]: e.target.value,
                                          }))
                                        }
                                        onKeyDown={(e) => {
                                          if (e.key === 'Enter') {
                                            e.preventDefault();
                                            void handleSaveInlinePrice(p);
                                          }
                                        }}
                                        className={`w-20 h-8 px-2 rounded border text-sm font-semibold text-right tabular-nums focus:outline-none focus:ring-2 focus:ring-[#FACC15] ${
                                          inlinePrices[p.id] !== undefined &&
                                          Number(inlinePrices[p.id]) !== p.price
                                            ? 'border-[#FACC15] bg-[#FACC15]/15 text-[#FACC15]'
                                            : 'border-white/15 bg-[#0C0D0D] text-white'
                                        }`}
                                      />
                                      <span className="text-xs font-normal text-white/55">
                                        ₽ / {p.unit}
                                      </span>
                                      {inlinePrices[p.id] !== undefined &&
                                        Number(inlinePrices[p.id]) !== p.price && (
                                          <button
                                            type="button"
                                            disabled={savingInlineId === p.id}
                                            onClick={() => void handleSaveInlinePrice(p)}
                                            title="Сохранить новую цену"
                                            aria-label={`Сохранить цену ${p.name}`}
                                            className="w-8 h-8 inline-flex items-center justify-center rounded bg-[#FACC15] text-[#0C0D0D] hover:bg-[#EAB308] cursor-pointer shrink-0"
                                          >
                                            <Check className="w-4 h-4" />
                                          </button>
                                        )}
                                    </div>
                                  )}
                                </td>
                                <td className="py-3 px-3">
                                  <button
                                    type="button"
                                    onClick={() => handleQuickToggleStock(p)}
                                    className={`text-xs font-medium px-2.5 py-1 rounded cursor-pointer border ${
                                      p.inStock
                                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                        : 'bg-white/5 text-white/55 border-white/15'
                                    }`}
                                  >
                                    {p.inStock ? 'Активен' : 'Скрыт'}
                                  </button>
                                </td>
                                <td className="py-3 px-3.5 text-right whitespace-nowrap">
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setIsNewProduct(false);
                                        setEditingProduct({ ...p });
                                      }}
                                      aria-label={`Редактировать ${p.name}`}
                                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                                    >
                                      <Pencil className="w-3.5 h-3.5" />
                                      <span>Изменить</span>
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteProduct(p)}
                                      aria-label={`Удалить ${p.name}`}
                                      title="Удалить товар"
                                      className="p-2 rounded-lg border border-white/10 bg-[#0C0D0D] text-white/65 hover:bg-red-500/15 hover:border-red-400/50 hover:text-red-400 cursor-pointer"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  )}
                </div>
              )}

              {tab === 'categories' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                    <p className="text-sm text-white/65">
                      Категории отображаются вкладками в каталоге. Слайдами верхнего баннера можно управлять во вкладке{' '}
                      <button
                        type="button"
                        onClick={() => setTab('slides')}
                        className="text-[#FACC15] underline underline-offset-4 hover:text-[#EAB308] cursor-pointer"
                      >
                        «Слайды»
                      </button>
                      .
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        setIsNewCategory(true);
                        setEditingCategory({
                          name: '',
                          subtitle: '',
                          image: '/assets/piknik/bgm.webp',
                          order: categories.length + 1,
                        });
                      }}
                      className="inline-flex items-center justify-center gap-2 px-4 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Добавить категорию</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {categories.map((cat) => (
                      <div
                        key={cat.id}
                        className="border border-white/10 rounded-xl p-4 flex gap-4 bg-[#171918]"
                      >
                        <div className="w-24 h-24 rounded-lg overflow-hidden bg-[#0C0D0D] shrink-0 border border-white/10">
                          <ResilientImage
                            src={cat.image}
                            alt={cat.name}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="flex-1 min-w-0 flex flex-col justify-between">
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <h3 className="font-semibold text-white truncate">{cat.name}</h3>
                              <span className="text-xs text-[#FACC15] tabular-nums font-medium">
                                #{cat.order}
                              </span>
                            </div>
                            <p className="text-xs text-white/60 mt-1 line-clamp-2">
                              {cat.subtitle}
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-2">
                            <button
                              type="button"
                              onClick={() => {
                                setIsNewCategory(false);
                                setEditingCategory({ ...cat });
                              }}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                              <span>Изменить</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteCategory(cat)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-red-400 hover:bg-red-500/15 hover:border-red-400/50 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Удалить</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {tab === 'slides' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3">
                    <div>
                      <h3 className="font-display text-lg font-bold text-white">
                        Управление слайдами на главной странице
                      </h3>
                      <p className="text-xs sm:text-sm text-white/65 mt-0.5">
                        Добавляйте объявления, вакансии и акции, меняйте порядок показа, загружайте картинки или временно скрывайте слайды.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleSyncCategorySlides()}
                        className="inline-flex items-center justify-center gap-2 px-3.5 h-10 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Подтянуть категории</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsNewSlide(true);
                          setEditingSlide({
                            enabled: true,
                            order: sortedHeroSlides.length + 1,
                            eyebrow: 'Магазин «Пикник» · Новинка',
                            title: '',
                            subtitle: '',
                            location: 'г. Кандалакша, ул. Советская, д. 5',
                            image: 'preset:meat',
                            imageLayout: 'poster',
                            actionType: 'none',
                            actionValue: '',
                            ctaLabel: '',
                          });
                        }}
                        className="inline-flex items-center justify-center gap-2 px-4 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Добавить слайд</span>
                      </button>
                    </div>
                  </div>

                  {sortedHeroSlides.length === 0 ? (
                    <div className="rounded-xl border border-white/10 bg-[#171918] p-8 text-center text-sm text-white/60">
                      Слайдов пока нет. Нажмите «Добавить слайд» или «Подтянуть категории».
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sortedHeroSlides.map((slide, idx) => {
                        const actionSummary =
                          slide.actionType === 'phone'
                            ? `Звонок: ${slide.actionValue || settings.phone}`
                            : slide.actionType === 'url'
                              ? `Ссылка: ${slide.actionValue}`
                              : slide.actionType === 'category'
                                ? `Категория: ${
                                    categories.find((c) => c.id === slide.actionValue)?.name ||
                                    slide.actionValue
                                  }`
                                : 'Без кнопки';
                        return (
                          <div
                            key={slide.id}
                            className={`border rounded-xl p-4 flex flex-col sm:flex-row gap-4 bg-[#171918] ${
                              slide.enabled ? 'border-white/10' : 'border-white/5 opacity-65'
                            }`}
                          >
                            <div className="w-full sm:w-32 h-32 rounded-lg overflow-hidden bg-[#0C0D0D] shrink-0 border border-white/10">
                              <ResilientImage
                                src={resolveHeroSlideImage(slide.image, slide.title)}
                                alt={slide.title}
                                className="w-full h-full object-cover"
                              />
                            </div>

                            <div className="flex-1 min-w-0 flex flex-col justify-between gap-2.5">
                              <div>
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                                    <span className="text-xs font-mono font-bold text-[#FACC15] tabular-nums">
                                      #{idx + 1}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded text-[11px] font-medium border ${
                                        slide.enabled
                                          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35'
                                          : 'bg-white/5 text-white/55 border-white/15'
                                      }`}
                                    >
                                      {slide.enabled ? 'Показывается' : 'Скрыт'}
                                    </span>
                                    <span className="text-[11px] text-white/55 truncate">
                                      {slide.imageLayout === 'poster'
                                        ? 'Постер справа'
                                        : 'Фото на фоне'}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-white/55 truncate max-w-full">
                                    {actionSummary}
                                  </span>
                                </div>

                                <div className="text-xs text-[#FACC15]/90 font-medium mt-1 truncate">
                                  {slide.eyebrow}
                                </div>
                                <h4 className="font-display text-base font-bold text-white mt-0.5">
                                  {slide.title}
                                </h4>
                                {slide.subtitle && (
                                  <p className="text-xs text-white/65 mt-1 line-clamp-2 whitespace-pre-line">
                                    {slide.subtitle}
                                  </p>
                                )}
                              </div>

                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={saving || idx === 0}
                                    onClick={() => void handleMoveSlide(slide.id, 'up')}
                                    aria-label="Переместить выше"
                                    title="Переместить выше"
                                    className="w-8 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] flex items-center justify-center text-white/80 hover:border-[#FACC15] hover:text-[#FACC15] disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowUp className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving || idx === sortedHeroSlides.length - 1}
                                    onClick={() => void handleMoveSlide(slide.id, 'down')}
                                    aria-label="Переместить ниже"
                                    title="Переместить ниже"
                                    className="w-8 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] flex items-center justify-center text-white/80 hover:border-[#FACC15] hover:text-[#FACC15] disabled:opacity-35 cursor-pointer"
                                  >
                                    <ArrowDown className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => void handleToggleSlideEnabled(slide)}
                                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                                  >
                                    {slide.enabled ? (
                                      <>
                                        <EyeOff className="w-3.5 h-3.5" />
                                        <span>Скрыть</span>
                                      </>
                                    ) : (
                                      <>
                                        <Eye className="w-3.5 h-3.5" />
                                        <span>Включить</span>
                                      </>
                                    )}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setIsNewSlide(false);
                                      setConfirmDeleteSlideId(null);
                                      setEditingSlide({ ...slide });
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                    <span>Изменить</span>
                                  </button>
                                </div>

                                {confirmDeleteSlideId === slide.id ? (
                                  <div className="flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={saving}
                                      onClick={() => void handleDeleteSlide(slide)}
                                      className="px-2.5 h-8 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 cursor-pointer"
                                    >
                                      Удалить точно
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteSlideId(null)}
                                      className="px-2.5 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white/75 hover:text-white cursor-pointer"
                                    >
                                      Отмена
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteSlideId(slide.id)}
                                    className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-red-400 hover:bg-red-500/15 hover:border-red-400/50 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Удалить</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              {tab === 'orders' && (
                <div className="space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 flex-1">
                      <div className="relative flex-1 max-w-xs">
                        <Search className="w-4 h-4 text-white/45 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="search"
                          value={orderSearch}
                          onChange={(e) => setOrderSearch(e.target.value)}
                          placeholder="Поиск по №, имени, телефону..."
                          className="w-full h-9 pl-9 pr-3 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/40 focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                        />
                      </div>
                      <div className="text-xs text-white/60 whitespace-nowrap">
                        Всего: <strong className="text-white tabular-nums">{orders.length}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleManualOrdersRefresh()}
                      disabled={refreshingOrders}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 transition-colors cursor-pointer shrink-0"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${refreshingOrders ? 'animate-spin' : ''}`} />
                      <span>Обновить</span>
                    </button>
                  </div>
                  {(() => {
                    const q = normalizeSearchText(orderSearch);
                    const filteredOrders = q
                      ? orders.filter(
                          (o) =>
                            normalizeSearchText(o.orderNumber).includes(q) ||
                            normalizeSearchText(o.customerName).includes(q) ||
                            normalizeSearchText(o.phone).includes(q) ||
                            normalizeSearchText(o.address).includes(q),
                        )
                      : orders;

                    if (filteredOrders.length === 0) {
                      return (
                        <div className="py-14 text-center text-sm text-white/60">
                          {orders.length === 0
                            ? 'Поступивших заказов пока нет.'
                            : 'Заказы по вашему запросу не найдены.'}
                        </div>
                      );
                    }

                    return filteredOrders.map((order) => {
                      const copyOrderText = () => {
                        const lines = [
                          `Заказ ${order.orderNumber} (${order.status})`,
                          `Клиент: ${order.customerName}, ${order.phone}`,
                          `${order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}: ${order.address}${order.apartment ? `, ${order.apartment}` : ''}`,
                          `Слот: ${order.deliveryDate} · ${order.deliverySlot}`,
                          `Оплата: ${order.paymentMethod === 'card' ? 'Картой' : `Наличными${order.cashChange ? ` (сдача с ${order.cashChange})` : ''}`}`,
                          'Состав:',
                          ...order.items.map(
                            (it) =>
                              `- ${it.name}${it.variantLabel ? ` (${it.variantLabel})` : ''} × ${formatQuantity(it.quantity, it.unit)} = ${formatPrice(Math.round(it.price * it.quantity))}`,
                          ),
                          `Итого: ${formatPrice(order.total)}`,
                        ];
                        void navigator.clipboard?.writeText(lines.join('\n')).then(() => {
                          notify(`Состав заказа ${order.orderNumber} скопирован`);
                        });
                      };

                      return (
                        <div
                          key={order.id}
                          className="border border-white/10 rounded-xl p-5 bg-[#171918] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#FACC15] tabular-nums">
                                Заказ {order.orderNumber}
                              </span>
                              <span className="text-xs text-white/55 tabular-nums">
                                {new Intl.DateTimeFormat('ru-RU', {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }).format(new Date(order.createdAt))}
                              </span>
                              {order.completedByCustomer && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-medium text-emerald-300">
                                  Завершён клиентом
                                </span>
                              )}
                              {order.cancelledByCustomer && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-[11px] font-medium text-red-300">
                                  Отменён клиентом
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={copyOrderText}
                                title="Скопировать состав заказа"
                                className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white/75 hover:border-[#FACC15]/60 hover:text-[#FACC15] cursor-pointer"
                              >
                                <Copy className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Копировать</span>
                              </button>
                              <select
                                value={order.status}
                                onChange={(e) =>
                                  handleUpdateOrderStatus(order.id, e.target.value as Order['status'])
                                }
                                aria-label={`Статус заказа ${order.orderNumber}`}
                                className="h-9 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15] cursor-pointer"
                              >
                                {ORDER_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-white/65">
                            <div>
                              Клиент: <strong className="text-white">{order.customerName}</strong> ·{' '}
                              <span className="tabular-nums">{order.phone}</span>
                            </div>
                            <div>
                              {order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}:{' '}
                              <strong className="text-white">{order.address}</strong>
                              {order.apartment ? `, ${order.apartment}` : ''}
                            </div>
                            <div>
                              Слот: <strong className="text-white">{order.deliveryDate}</strong> (
                              {order.deliverySlot})
                            </div>
                            <div>
                              Оплата:{' '}
                              <strong className="text-white">
                                {order.paymentMethod === 'card'
                                  ? 'Картой'
                                  : `Наличными${order.cashChange ? ` (сдача с ${order.cashChange})` : ''}`}
                              </strong>{' '}
                              · Итого:{' '}
                              <strong className="text-[#FACC15] tabular-nums">
                                {formatPrice(order.total)}
                              </strong>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-white/10 text-xs text-white/80 space-y-1">
                            {order.items.map((it) => (
                              <div
                                key={`${it.productId}_${it.variantId || 'base'}`}
                                className="flex justify-between"
                              >
                                <span>
                                  {it.name}
                                  {it.variantLabel ? ` (${it.variantLabel})` : ''} ×{' '}
                                  {formatQuantity(it.quantity, it.unit)}
                                </span>
                                <span className="tabular-nums font-medium text-white">
                                  {formatPrice(Math.round(it.price * it.quantity))}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}

              {tab === 'stats' && (
                <div className="space-y-5">
                  {/* Date quick filters & custom date range */}
                  <div className="rounded-xl border border-white/10 bg-[#171918] p-4 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          { id: 'all', label: 'Всё время' },
                          { id: 'today', label: 'Сегодня' },
                          { id: 'yesterday', label: 'Вчера' },
                          { id: 'week', label: 'Неделя' },
                          { id: 'month', label: 'Месяц' },
                        ].map((btn) => {
                          const active = statsPreset === btn.id;
                          return (
                            <button
                              key={btn.id}
                              type="button"
                              onClick={() =>
                                applyStatsPreset(btn.id as Exclude<StatsPreset, 'custom'>)
                              }
                              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15]'
                                  : 'bg-[#0C0D0D] text-white/80 border-white/15 hover:border-[#FACC15]/50 hover:text-white'
                              }`}
                            >
                              {btn.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSendDailyTelegramReport()}
                          disabled={saving}
                          title="Отправить сводку за сегодня (выполненные, отменённые и сумму)"
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Отчёт за день</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleManualOrdersRefresh()}
                          disabled={refreshingOrders}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 transition-colors cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${refreshingOrders ? 'animate-spin' : ''}`} />
                          <span>Обновить</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-white/55">
                      Автоматический отчёт (выполненные, отменённые заказы, сумма и посещаемость сайта за день) формируется ежедневно в <strong className="text-white/80">20:00 МСК</strong>.
                    </p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      <div>
                        <label
                          htmlFor="stats-from"
                          className="flex items-center gap-1.5 text-xs text-white/65 mb-1"
                        >
                          <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                          <span>С даты</span>
                        </label>
                        <input
                          id="stats-from"
                          type="date"
                          value={statsFrom}
                          onChange={(e) => {
                            setStatsPreset('custom');
                            setStatsFrom(e.target.value);
                          }}
                          className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="stats-to"
                          className="flex items-center gap-1.5 text-xs text-white/65 mb-1"
                        >
                          <Calendar className="w-3.5 h-3.5 text-[#FACC15]" />
                          <span>По дату</span>
                        </label>
                        <input
                          id="stats-to"
                          type="date"
                          value={statsTo}
                          onChange={(e) => {
                            setStatsPreset('custom');
                            setStatsTo(e.target.value);
                          }}
                          className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15]"
                        />
                      </div>
                    </div>
                  </div>

                  {/* KPI Summary Cards: Orders */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-xl border border-white/10 bg-[#171918] p-4">
                      <div className="text-xs text-white/60">Количество заказов</div>
                      <div className="text-2xl font-bold text-white tabular-nums mt-1">
                        {orderStats.totalCount}
                      </div>
                      <div className="text-[11px] text-white/55 mt-1 tabular-nums">
                        Активных: {orderStats.activeCount} · Выполнено: {orderStats.doneCount}
                        {orderStats.cancelledCount > 0
                          ? ` · Отменено: ${orderStats.cancelledCount}`
                          : ''}
                      </div>
                    </div>

                    <div className="rounded-xl border border-[#FACC15]/30 bg-[#171918] p-4">
                      <div className="text-xs text-white/60">Общая стоимость заказов</div>
                      <div className="text-2xl font-bold text-[#FACC15] tabular-nums mt-1">
                        {formatPrice(orderStats.totalRevenue)}
                      </div>
                      <div className="text-[11px] text-white/55 mt-1">
                        Без учёта отменённых заказов
                      </div>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-[#171918] p-4">
                      <div className="text-xs text-white/60">Средний чек</div>
                      <div className="text-2xl font-bold text-white tabular-nums mt-1">
                        {formatPrice(orderStats.averageCheck)}
                      </div>
                      <div className="text-[11px] text-white/55 mt-1 tabular-nums">
                        По {orderStats.validCount} принятым/активным заказам
                      </div>
                    </div>
                  </div>

                  {/* KPI Summary Cards: Website Visit Analytics */}
                  {(() => {
                    const uniqueVisitors = visitAnalytics?.period.uniqueVisitors ?? 0;
                    const totalViews = visitAnalytics?.period.totalViews ?? 0;
                    const conversionPct =
                      uniqueVisitors > 0
                        ? ((orderStats.validCount / uniqueVisitors) * 100).toFixed(1)
                        : '0';
                    const platforms = visitAnalytics?.period.platforms;
                    const sourceParts: string[] = [];
                    if (platforms) {
                      if (platforms.web > 0) sourceParts.push(`Сайт: ${platforms.web}`);
                      if (platforms.pwa > 0) sourceParts.push(`Приложение: ${platforms.pwa}`);
                      if (platforms.telegram > 0) sourceParts.push(`Telegram: ${platforms.telegram}`);
                      if (platforms.max > 0) sourceParts.push(`MAX: ${platforms.max}`);
                    }
                    const dailyList = visitAnalytics?.period.daily ?? [];
                    const onlineNowCount = visitAnalytics?.behavior?.activeVisitorsNow.length ?? 0;
                    const cartAddsCount = visitAnalytics?.behavior?.funnel.addToCartEvents ?? 0;

                    return (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2.5">
                            <h3 className="text-sm font-semibold text-white">
                              Посещаемость сайта (МСК)
                            </h3>
                            {onlineNowCount > 0 && (
                              <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-medium text-emerald-300 tabular-nums">
                                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                                Онлайн сейчас: {onlineNowCount}
                              </span>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={() => setIsDetailedStatsOpen(true)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] transition-colors cursor-pointer shadow"
                          >
                            <Activity className="w-3.5 h-3.5" />
                            <span>Подробная статистика{cartAddsCount > 0 ? ` (в корзину: ${cartAddsCount})` : ''}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="rounded-xl border border-white/10 bg-[#171918] p-4">
                            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                              <span>Уникальные посетители</span>
                              <Users className="w-3.5 h-3.5 text-[#FACC15]" />
                            </div>
                            <div className="text-2xl font-bold text-white tabular-nums mt-1">
                              {uniqueVisitors}
                            </div>
                            <div className="text-[11px] text-white/55 mt-1 tabular-nums">
                              Сегодня: {visitAnalytics?.today.uniqueVisitors ?? 0} · Вчера:{' '}
                              {visitAnalytics?.yesterday.uniqueVisitors ?? 0}
                            </div>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-[#171918] p-4">
                            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                              <span>Просмотры страниц</span>
                              <Eye className="w-3.5 h-3.5 text-[#FACC15]" />
                            </div>
                            <div className="text-2xl font-bold text-white tabular-nums mt-1">
                              {totalViews}
                            </div>
                            <div className="text-[11px] text-white/55 mt-1 tabular-nums">
                              За всё время: {visitAnalytics?.allTime.totalViews ?? 0}
                            </div>
                          </div>

                          <div className="rounded-xl border border-white/10 bg-[#171918] p-4">
                            <div className="flex items-center justify-between gap-2 text-xs text-white/60">
                              <span>Конверсия в заказ</span>
                              <TrendingUp className="w-3.5 h-3.5 text-[#FACC15]" />
                            </div>
                            <div className="text-2xl font-bold text-[#FACC15] tabular-nums mt-1">
                              {conversionPct}%
                            </div>
                            <div className="text-[11px] text-white/55 mt-1 tabular-nums truncate">
                              {sourceParts.length > 0
                                ? sourceParts.join(' · ')
                                : 'Источники появятся после визитов'}
                            </div>
                          </div>
                        </div>

                        {dailyList.length > 0 && (
                          <div className="rounded-xl border border-white/10 bg-[#171918] overflow-hidden">
                            <div className="px-4 py-2.5 border-b border-white/10 text-xs font-semibold text-white/80">
                              Посещаемость и заказы по дням
                            </div>
                            <div className="divide-y divide-white/10 max-h-64 overflow-y-auto">
                              {dailyList.map((day) => {
                                const [yyyy, mm, dd] = day.dateIso.split('-');
                                const displayDay =
                                  yyyy && mm && dd ? `${dd}.${mm}.${yyyy}` : day.dateIso;
                                const dayOrders = ordersByMoscowDateMap.get(day.dateIso);
                                const daySources: string[] = [];
                                if (day.platforms.web > 0) daySources.push(`Сайт ${day.platforms.web}`);
                                if (day.platforms.pwa > 0) daySources.push(`PWA ${day.platforms.pwa}`);
                                if (day.platforms.telegram > 0)
                                  daySources.push(`TG ${day.platforms.telegram}`);
                                if (day.platforms.max > 0) daySources.push(`MAX ${day.platforms.max}`);

                                return (
                                  <div
                                    key={day.dateIso}
                                    className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="flex items-center gap-3">
                                      <span className="font-semibold text-white tabular-nums">
                                        {displayDay}
                                      </span>
                                      {daySources.length > 0 && (
                                        <span className="text-[11px] text-white/50 tabular-nums">
                                          {daySources.join(' · ')}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 tabular-nums">
                                      <span className="text-white/75">
                                        Посетители:{' '}
                                        <strong className="text-white">{day.uniqueVisitors}</strong>
                                      </span>
                                      <span className="text-white/75">
                                        Просмотры: <strong className="text-white">{day.views}</strong>
                                      </span>
                                      <span className="text-white/75">
                                        Заказы:{' '}
                                        <strong className="text-[#FACC15]">
                                          {dayOrders ? dayOrders.valid : 0}
                                        </strong>
                                        {dayOrders && dayOrders.revenue > 0
                                          ? ` (${formatPrice(dayOrders.revenue)})`
                                          : ''}
                                      </span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {/* Filtered Order History */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-white">
                        История заказов за период ({statsFilteredOrders.length})
                      </h3>
                    </div>

                    {statsFilteredOrders.length === 0 ? (
                      <div className="py-12 text-center text-sm text-white/60 rounded-xl border border-white/10 bg-[#171918]">
                        За выбранный период заказов не найдено.
                      </div>
                    ) : (
                      statsFilteredOrders.map((order) => (
                        <div
                          key={order.id}
                          className="border border-white/10 rounded-xl p-4 sm:p-5 bg-[#171918] space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-[#FACC15] tabular-nums">
                                Заказ {order.orderNumber}
                              </span>
                              <span className="text-xs text-white/55 tabular-nums">
                                {new Intl.DateTimeFormat('ru-RU', {
                                  day: 'numeric',
                                  month: 'short',
                                  year: 'numeric',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                }).format(new Date(order.createdAt))}
                              </span>
                              {order.completedByCustomer && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-medium text-emerald-300">
                                  Завершён клиентом
                                </span>
                              )}
                              {order.cancelledByCustomer && (
                                <span className="inline-flex items-center px-2 py-0.5 rounded bg-red-500/15 border border-red-500/35 text-[11px] font-medium text-red-300">
                                  Отменён клиентом
                                </span>
                              )}
                            </div>

                            <select
                              value={order.status}
                              onChange={(e) =>
                                handleUpdateOrderStatus(order.id, e.target.value as Order['status'])
                              }
                              aria-label={`Статус заказа ${order.orderNumber}`}
                              className="h-9 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-[#FACC15] cursor-pointer"
                            >
                              {ORDER_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-white/65">
                            <div>
                              Клиент: <strong className="text-white">{order.customerName}</strong> ·{' '}
                              <span className="tabular-nums">{order.phone}</span>
                            </div>
                            <div>
                              {order.deliveryType === 'pickup' ? 'Самовывоз' : 'Доставка'}:{' '}
                              <strong className="text-white">{order.address}</strong>
                              {order.apartment ? `, ${order.apartment}` : ''}
                            </div>
                            <div>
                              Слот: <strong className="text-white">{order.deliveryDate}</strong> (
                              {order.deliverySlot})
                            </div>
                            <div>
                              Оплата:{' '}
                              <strong className="text-white">
                                {order.paymentMethod === 'card' ? 'Картой' : 'Наличными'}
                              </strong>{' '}
                              · Итого:{' '}
                              <strong className="text-[#FACC15] tabular-nums">
                                {formatPrice(order.total)}
                              </strong>
                            </div>
                          </div>

                          <div className="pt-2 border-t border-white/10 text-xs text-white/80 space-y-1">
                            {order.items.map((it) => (
                              <div
                                key={`${it.productId}_${it.variantId || 'base'}`}
                                className="flex justify-between"
                              >
                                <span>
                                  {it.name}
                                  {it.variantLabel ? ` (${it.variantLabel})` : ''} ×{' '}
                                  {formatQuantity(it.quantity, it.unit)}
                                </span>
                                <span className="tabular-nums font-medium text-white">
                                  {formatPrice(Math.round(it.price * it.quantity))}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}

              {tab === 'settings' && (() => {
                const openStatus = getStoreOpenStatus(settingsDraft);
                const parsedSlots = slotsDraftText
                  .split(/\r?\n|,/)
                  .map((s) => s.trim())
                  .filter(Boolean)
                  .slice(0, 12);
                const subTabs: Array<{
                  id: SettingsSubTab;
                  label: string;
                  icon: typeof Clock;
                  badge?: string;
                }> = [
                  {
                    id: 'hours',
                    label: 'Режим работы',
                    icon: Clock,
                    badge: settingsDraft.ordersPaused ? 'Пауза' : undefined,
                  },
                  { id: 'delivery', label: 'Доставка и скидки', icon: Truck },
                  { id: 'checkout', label: 'Получение и оплата', icon: CreditCard },
                  { id: 'contacts', label: 'Контакты и акции', icon: Store },
                  { id: 'notifications', label: 'Уведомления', icon: Bell },
                  { id: 'broadcast', label: 'Рассылка', icon: Send },
                  {
                    id: 'announcement',
                    label: 'Анонс-баннер',
                    icon: Megaphone,
                    badge: settingsDraft.announcementEnabled ? 'Вкл' : undefined,
                  },
                  {
                    id: 'vk',
                    label: 'ВКонтакте',
                    icon: Newspaper,
                    badge: vkDraft?.enabled ? 'Вкл' : undefined,
                  },
                  {
                    id: 'contest',
                    label: 'Розыгрыши',
                    icon: Trophy,
                    badge: contestDraft?.enabled ? 'Вкл' : undefined,
                  },
                ];

                return (
                  <div className="max-w-3xl space-y-5">
                    {/* Sub-tabs grid inside Settings */}
                    <div className="bg-[#171918] border border-white/10 rounded-2xl p-2 grid grid-cols-2 gap-1.5">
                      {subTabs.map((item) => {
                        const Icon = item.icon;
                        const isActive = settingsSubTab === item.id;
                        return (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => setSettingsSubTab(item.id)}
                            className={`flex items-center justify-center sm:justify-start gap-2 px-3 py-2.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                              isActive
                                ? 'bg-[#FACC15] text-[#0C0D0D] font-semibold shadow-sm'
                                : 'text-white/75 hover:text-white hover:bg-white/5'
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span className="truncate">{item.label}</span>
                            {item.badge && (
                              <span
                                className={`ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                  isActive
                                    ? 'bg-[#0C0D0D]/15 text-[#0C0D0D]'
                                    : item.id === 'hours'
                                      ? 'bg-amber-500/20 text-amber-300'
                                      : 'bg-[#FACC15]/20 text-[#FACC15]'
                                }`}
                              >
                                {item.badge}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>

                    {/* Sub-tab 1: Режим работы */}
                    {settingsSubTab === 'hours' && (
                      <div className="space-y-4">
                        <div>
                          <h3 className="font-display text-xl sm:text-2xl font-bold text-white">
                            Режим работы и приём заказов
                          </h3>
                          <p className="text-xs sm:text-sm text-white/60 mt-1 leading-relaxed">
                            Управляет часами приёма заказов на сайте, слотами доставки и серверной проверкой (время московское, МСК).
                          </p>
                        </div>

                        {/* Live Status Card */}
                        <div className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-3">
                          <div className="flex items-start gap-2.5">
                            {openStatus.isPaused ? (
                              <PauseCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                            ) : (
                              <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                            )}
                            <div className="min-w-0">
                              <div className="text-sm sm:text-base font-semibold text-white">
                                Сейчас на сайте: {openStatus.statusText.toLowerCase()}
                              </div>
                              <div className="text-xs text-white/60 font-mono mt-1 tabular-nums">
                                Москва: {openStatus.mskTimeStr} МСК
                              </div>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-white/10">
                            <div className="text-xs text-white/55">
                              Как увидят клиенты после сохранения:
                            </div>
                            <div className="text-sm font-medium text-white mt-0.5">
                              {settingsDraft.workHoursLabel} (МСК)
                            </div>
                            <div className="text-xs text-white/65 mt-0.5">
                              Доставка: {settingsDraft.deliveryHoursLabel}
                            </div>
                          </div>
                        </div>

                        {/* Emergency Pause Card */}
                        <div
                          className={`border rounded-2xl p-4 sm:p-5 space-y-3 ${
                            settingsDraft.ordersPaused
                              ? 'border-amber-500/45 bg-amber-500/10'
                              : 'border-white/15 bg-[#171918]'
                          }`}
                        >
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5">
                              <PauseCircle
                                className={`w-5 h-5 shrink-0 mt-0.5 ${
                                  settingsDraft.ordersPaused ? 'text-amber-400' : 'text-white/70'
                                }`}
                              />
                              <div>
                                <div className="text-sm font-semibold text-white">
                                  Экстренная пауза
                                </div>
                                <div className="text-xs text-white/65 mt-0.5">
                                  Мгновенно останавливает оформление новых заказов на сайте и показывает клиентам причину.
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => {
                                const nextPaused = !settingsDraft.ordersPaused;
                                const updated = { ...settingsDraft, ordersPaused: nextPaused };
                                setSettingsDraft(updated);
                                void handleSaveSettings(
                                  updated,
                                  nextPaused
                                    ? 'Экстренная пауза включена — заказы временно остановлены'
                                    : 'Приём заказов возобновлён',
                                );
                              }}
                              className={`inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                                settingsDraft.ordersPaused
                                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                                  : 'bg-amber-500/15 text-amber-300 border-amber-500/40 hover:bg-amber-500/25'
                              }`}
                            >
                              {settingsDraft.ordersPaused ? (
                                <>
                                  <PlayCircle className="w-4 h-4" />
                                  <span>Возобновить приём</span>
                                </>
                              ) : (
                                <>
                                  <PauseCircle className="w-4 h-4" />
                                  <span>Поставить на паузу</span>
                                </>
                              )}
                            </button>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Сообщение для покупателей во время паузы
                            </label>
                            <input
                              type="text"
                              value={settingsDraft.ordersPausedReason}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  ordersPausedReason: e.target.value,
                                })
                              }
                              placeholder="Приём заказов временно приостановлен. Пожалуйста, попробуйте чуть позже."
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                        </div>

                        {/* Hours & Slots Form */}
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveSettings(
                              {
                                ...settingsDraft,
                                deliverySlots:
                                  parsedSlots.length > 0
                                    ? parsedSlots
                                    : DEFAULT_STORE_SETTINGS.deliverySlots,
                              },
                              'Режим работы и слоты доставки сохранены',
                            );
                          }}
                          className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-4"
                        >
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Открытие магазина (МСК)
                              </label>
                              <input
                                type="time"
                                value={settingsDraft.workStartTime}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    workStartTime: e.target.value,
                                  })
                                }
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Закрытие магазина (МСК)
                              </label>
                              <input
                                type="time"
                                value={settingsDraft.workEndTime}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    workEndTime: e.target.value,
                                  })
                                }
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Стоп заказов «на сегодня» (МСК)
                              </label>
                              <input
                                type="time"
                                value={settingsDraft.orderCutoffTime}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    orderCutoffTime: e.target.value,
                                  })
                                }
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Строка графика магазина на сайте
                              </label>
                              <input
                                type="text"
                                value={settingsDraft.workHoursLabel}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    workHoursLabel: e.target.value,
                                  })
                                }
                                placeholder="Ежедневно с 10:30 до 18:30"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Строка графика доставки на сайте
                              </label>
                              <input
                                type="text"
                                value={settingsDraft.deliveryHoursLabel}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    deliveryHoursLabel: e.target.value,
                                  })
                                }
                                placeholder="Пн–Сб с 10:30 до 18:30 (воскресенье — выходной)"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                          </div>

                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10">
                            <div>
                              <div className="text-xs sm:text-sm font-medium text-white">
                                Доставка по воскресеньям
                              </div>
                              <div className="text-[11px] text-white/60 mt-0.5">
                                По умолчанию в воскресенье работает только самовывоз.
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  sundayDeliveryEnabled: !settingsDraft.sundayDeliveryEnabled,
                                })
                              }
                              className={`px-3.5 py-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                                settingsDraft.sundayDeliveryEnabled
                                  ? 'bg-[#FACC15] text-[#0C0D0D] border-[#FACC15]'
                                  : 'bg-[#171918] text-white/75 border-white/15 hover:border-white/30'
                              }`}
                            >
                              {settingsDraft.sundayDeliveryEnabled ? 'Включена' : 'Выходной (выкл)'}
                            </button>
                          </div>

                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1.5">
                              <label className="text-xs font-medium text-white/75">
                                Временные слоты доставки (каждый с новой строки)
                              </label>
                              <span className="text-[11px] text-white/50 tabular-nums">
                                Активно слотов: {parsedSlots.length}
                              </span>
                            </div>
                            <textarea
                              rows={4}
                              value={slotsDraftText}
                              onChange={(e) => setSlotsDraftText(e.target.value)}
                              placeholder={'10:30 – 12:30\n12:30 – 14:30\n14:30 – 16:30\n16:30 – 18:30'}
                              className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs sm:text-sm text-white font-mono focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>

                          <div className="flex justify-end pt-1">
                            <button
                              type="submit"
                              disabled={saving}
                              className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                              <span>{saving ? 'Сохранение...' : 'Сохранить режим работы'}</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {/* Sub-tab 2: Доставка и скидки */}
                    {settingsSubTab === 'delivery' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveSettings(
                            settingsDraft,
                            'Условия доставки и скидок сохранены',
                          );
                        }}
                        className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-5"
                      >
                        <div>
                          <h3 className="font-display text-xl font-bold text-white">
                            Доставка и скидки
                          </h3>
                          <p className="text-xs sm:text-sm text-white/60 mt-1">
                            Тарифы сразу обновляются в корзине, блоке доставки и серверном расчёте суммы заказа.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Минимальная сумма доставки (₽)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={50000}
                              step={50}
                              value={settingsDraft.minDeliveryOrder}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  minDeliveryOrder: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Стоимость курьерской доставки (₽)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={5000}
                              step={50}
                              value={settingsDraft.deliveryFee}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  deliveryFee: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Бесплатная доставка от суммы (₽)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={100000}
                              step={100}
                              value={settingsDraft.freeDeliveryFrom}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  freeDeliveryFrom: Number(e.target.value) || 0,
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                          <div>
                            <label className="flex items-center gap-1.5 text-xs font-medium text-white/75 mb-1.5">
                              <Percent className="w-3.5 h-3.5 text-[#FACC15]" />
                              <span>Скидка на самовывоз (0–30%)</span>
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={30}
                              step={1}
                              value={settingsDraft.pickupDiscountPercent}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  pickupDiscountPercent: Math.max(
                                    0,
                                    Math.min(30, Number(e.target.value) || 0),
                                  ),
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/75 mb-1.5">
                            Описание условий доставки на странице сайта
                          </label>
                          <textarea
                            rows={3}
                            value={settingsDraft.deliveryNote}
                            onChange={(e) =>
                              setSettingsDraft({ ...settingsDraft, deliveryNote: e.target.value })
                            }
                            className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{saving ? 'Сохранение...' : 'Сохранить тарифы и скидки'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Sub-tab 3: Получение и оплата */}
                    {settingsSubTab === 'checkout' && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveSettings(
                            settingsDraft,
                            'Способы получения и оплаты сохранены',
                          );
                        }}
                        className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-5"
                      >
                        <div>
                          <h3 className="font-display text-xl font-bold text-white">
                            Получение и оплата
                          </h3>
                          <p className="text-xs sm:text-sm text-white/60 mt-1">
                            Включайте и отключайте доступные варианты доставки, самовывоза и приёма оплаты.
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <button
                            type="button"
                            onClick={() => {
                              if (settingsDraft.allowDelivery && !settingsDraft.allowPickup) {
                                notify('Должен оставаться хотя бы один способ получения');
                                return;
                              }
                              setSettingsDraft({
                                ...settingsDraft,
                                allowDelivery: !settingsDraft.allowDelivery,
                              });
                            }}
                            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              settingsDraft.allowDelivery
                                ? 'border-[#FACC15]/50 bg-[#FACC15]/10'
                                : 'border-white/10 bg-[#0C0D0D] opacity-75'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">
                                Курьерская доставка
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                  settingsDraft.allowDelivery
                                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                                    : 'bg-white/10 text-white/65'
                                }`}
                              >
                                {settingsDraft.allowDelivery ? 'Вкл' : 'Выкл'}
                              </span>
                            </div>
                            <p className="text-xs text-white/60 mt-1">Доставка по г. Кандалакша</p>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (settingsDraft.allowPickup && !settingsDraft.allowDelivery) {
                                notify('Должен оставаться хотя бы один способ получения');
                                return;
                              }
                              setSettingsDraft({
                                ...settingsDraft,
                                allowPickup: !settingsDraft.allowPickup,
                              });
                            }}
                            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              settingsDraft.allowPickup
                                ? 'border-[#FACC15]/50 bg-[#FACC15]/10'
                                : 'border-white/10 bg-[#0C0D0D] opacity-75'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">
                                Самовывоз из магазина
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                  settingsDraft.allowPickup
                                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                                    : 'bg-white/10 text-white/65'
                                }`}
                              >
                                {settingsDraft.allowPickup ? 'Вкл' : 'Выкл'}
                              </span>
                            </div>
                            <p className="text-xs text-white/60 mt-1">
                              ул. Советская, д. 5 и ул. Комсомольская, д. 13А
                            </p>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (settingsDraft.allowCardPayment && !settingsDraft.allowCashPayment) {
                                notify('Должен оставаться хотя бы один способ оплаты');
                                return;
                              }
                              setSettingsDraft({
                                ...settingsDraft,
                                allowCardPayment: !settingsDraft.allowCardPayment,
                              });
                            }}
                            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              settingsDraft.allowCardPayment
                                ? 'border-[#FACC15]/50 bg-[#FACC15]/10'
                                : 'border-white/10 bg-[#0C0D0D] opacity-75'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">
                                Картой при получении
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                  settingsDraft.allowCardPayment
                                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                                    : 'bg-white/10 text-white/65'
                                }`}
                              >
                                {settingsDraft.allowCardPayment ? 'Вкл' : 'Выкл'}
                              </span>
                            </div>
                            <p className="text-xs text-white/60 mt-1">Терминал у курьера и на кассе</p>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (settingsDraft.allowCashPayment && !settingsDraft.allowCardPayment) {
                                notify('Должен оставаться хотя бы один способ оплаты');
                                return;
                              }
                              setSettingsDraft({
                                ...settingsDraft,
                                allowCashPayment: !settingsDraft.allowCashPayment,
                              });
                            }}
                            className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                              settingsDraft.allowCashPayment
                                ? 'border-[#FACC15]/50 bg-[#FACC15]/10'
                                : 'border-white/10 bg-[#0C0D0D] opacity-75'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-sm font-semibold text-white">
                                Наличными при получении
                              </span>
                              <span
                                className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                  settingsDraft.allowCashPayment
                                    ? 'bg-[#FACC15] text-[#0C0D0D]'
                                    : 'bg-white/10 text-white/65'
                                }`}
                              >
                                {settingsDraft.allowCashPayment ? 'Вкл' : 'Выкл'}
                              </span>
                            </div>
                            <p className="text-xs text-white/60 mt-1">С полем «сдача с суммы»</p>
                          </button>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/75 mb-1.5">
                            Комментарий для самовывоза
                          </label>
                          <textarea
                            rows={2}
                            value={settingsDraft.pickupNote}
                            onChange={(e) =>
                              setSettingsDraft({ ...settingsDraft, pickupNote: e.target.value })
                            }
                            className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                          />
                        </div>

                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{saving ? 'Сохранение...' : 'Сохранить способы'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Sub-tab 4: Контакты и акции */}
                    {settingsSubTab === 'contacts' && (
                      <div className="space-y-4">
                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveSettings(
                              settingsDraft,
                              'Контакты и промо-блок обновлены',
                            );
                          }}
                          className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-4"
                        >
                          <div>
                            <h3 className="font-display text-xl font-bold text-white">
                              Контакты и акции
                            </h3>
                            <p className="text-xs sm:text-sm text-white/60 mt-1">
                              Телефон, группа ВКонтакте и партнёрская ссылка обновляются в шапке, подвале и уведомлениях клиентам.
                            </p>
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Контактный телефон
                              </label>
                              <input
                                type="text"
                                value={settingsDraft.phone}
                                onChange={(e) =>
                                  setSettingsDraft({ ...settingsDraft, phone: e.target.value })
                                }
                                placeholder="+7 (911) 063-47-85"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Ссылка на группу ВКонтакте
                              </label>
                              <input
                                type="url"
                                value={settingsDraft.vkUrl}
                                onChange={(e) =>
                                  setSettingsDraft({ ...settingsDraft, vkUrl: e.target.value })
                                }
                                placeholder="https://vk.com/piknik_knd"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Название партнёрской кнопки в шапке
                              </label>
                              <input
                                type="text"
                                value={settingsDraft.partnerLinkLabel}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    partnerLinkLabel: e.target.value,
                                  })
                                }
                                placeholder="Хот-доги, шаверма"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                URL партнёрского сайта
                              </label>
                              <input
                                type="url"
                                value={settingsDraft.partnerUrl}
                                onChange={(e) =>
                                  setSettingsDraft({ ...settingsDraft, partnerUrl: e.target.value })
                                }
                                placeholder="https://edaknd.ru"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Промо-заметка в блоке доставки и корзине (необязательно)
                            </label>
                            <textarea
                              rows={2}
                              value={settingsDraft.promoNote}
                              onChange={(e) =>
                                setSettingsDraft({ ...settingsDraft, promoNote: e.target.value })
                              }
                              placeholder="Например: При заказе от 2 500 ₽ морс в подарок!"
                              className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={saving}
                              className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                              <span>{saving ? 'Сохранение...' : 'Сохранить контакты'}</span>
                            </button>
                          </div>
                        </form>

                        <div className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-3">
                          <div>
                            <h3 className="font-display text-lg font-bold text-white">
                              YML-фид каталога для Яндекса
                            </h3>
                            <p className="text-xs sm:text-sm text-white/60 mt-1">
                              Автоматически формируется из актуальных товаров, цен, категорий и фото. Вставьте ссылку в Яндекс Бизнес («Товары и услуги» → загрузить по ссылке YML), Яндекс Вебмастер или Директ.
                            </p>
                          </div>

                          {(() => {
                            const origin =
                              typeof window !== 'undefined' ? window.location.origin : '';
                            const fullFeedUrl = `${origin}/yml.xml`;
                            const inStockFeedUrl = `${origin}/yml.xml?inStockOnly=1`;
                            return (
                              <div className="space-y-2.5">
                                <div className="p-3 rounded-xl bg-[#0C0D0D] border border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
                                  <div className="min-w-0">
                                    <div className="text-[11px] text-white/55">
                                      Основная ссылка (все товары с ценой &gt; 0)
                                    </div>
                                    <div className="text-xs font-mono text-[#FACC15] truncate mt-0.5">
                                      {fullFeedUrl}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard
                                          ?.writeText(fullFeedUrl)
                                          .then(() => notify('Ссылка на YML-фид скопирована'))
                                          .catch(() => {});
                                      }}
                                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-semibold hover:bg-[#EAB308] cursor-pointer"
                                    >
                                      <Copy className="w-3.5 h-3.5" />
                                      <span>Скопировать</span>
                                    </button>
                                    <a
                                      href="/yml.xml"
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white hover:border-[#FACC15]/60 hover:text-[#FACC15]"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>Открыть</span>
                                    </a>
                                  </div>
                                </div>

                                <div className="p-3 rounded-xl bg-[#0C0D0D] border border-white/10 flex flex-col sm:flex-row sm:items-center gap-2.5 justify-between">
                                  <div className="min-w-0">
                                    <div className="text-[11px] text-white/55">
                                      Только товары в наличии
                                    </div>
                                    <div className="text-xs font-mono text-white/80 truncate mt-0.5">
                                      {inStockFeedUrl}
                                    </div>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      void navigator.clipboard
                                        ?.writeText(inStockFeedUrl)
                                        .then(() =>
                                          notify('Ссылка на YML-фид (в наличии) скопирована'),
                                        )
                                        .catch(() => {});
                                    }}
                                    className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] cursor-pointer shrink-0"
                                  >
                                    <Copy className="w-3.5 h-3.5" />
                                    <span>Скопировать</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {/* Sub-tab 5: Уведомления и Telegram-бот */}
                    {settingsSubTab === 'notifications' && (
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          try {
                            const maxOk = await saveMaxNotificationsConfig();
                            if (!maxOk) return;
                            const vkOk = await saveVkNotificationsConfig();
                            if (!vkOk) return;
                          } catch (err) {
                            setErrorMessage(
                              err instanceof Error
                                ? err.message
                                : 'Не удалось сохранить параметры MAX или ВКонтакте',
                            );
                            return;
                          }
                          await handleSaveSettings(
                            settingsDraft,
                            'Настройки уведомлений Telegram, MAX и ВКонтакте сохранены',
                          );
                        }}
                        className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-5"
                      >
                        <div>
                          <h3 className="font-display text-xl font-bold text-white">
                            Уведомления в Telegram, MAX и ВКонтакте
                          </h3>
                          <p className="text-xs sm:text-sm text-white/60 mt-1">
                            В Telegram и личных сообщениях ВКонтакте — карточки заказов с кнопками смены статуса. В рабочих беседах ВК и MAX — текстовые уведомления о заказах, отменах и напоминаниях.
                          </p>
                        </div>

                        <div className="space-y-2.5">
                          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 cursor-pointer">
                            <div>
                              <div className="text-sm font-medium text-white">
                                Уведомлять о новых заказах в Telegram
                              </div>
                              <div className="text-xs text-white/60">
                                Сообщение с составом и кнопками быстрой смены статуса
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settingsDraft.telegramNotifyNewOrders}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  telegramNotifyNewOrders: e.target.checked,
                                })
                              }
                              className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                            />
                          </label>

                          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 cursor-pointer">
                            <div>
                              <div className="text-sm font-medium text-white">
                                Отправлять клиентам смену статуса в Telegram-миниапп
                              </div>
                              <div className="text-xs text-white/60">
                                Уведомления «Принят», «В сборке», «В доставке», «Выполнен», «Отменён»
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settingsDraft.telegramNotifyStatusChanges}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  telegramNotifyStatusChanges: e.target.checked,
                                })
                              }
                              className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                            />
                          </label>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-3">
                            <label className="flex items-center justify-between gap-3 cursor-pointer">
                              <div>
                                <div className="text-sm font-medium text-white">
                                  Ежедневный автоматический отчёт в Telegram
                                </div>
                                <div className="text-xs text-white/60">
                                  Итоги по заказам, выручке и посещаемости каждый день
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={settingsDraft.telegramDailyReportEnabled}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    telegramDailyReportEnabled: e.target.checked,
                                  })
                                }
                                className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                              />
                            </label>

                            {settingsDraft.telegramDailyReportEnabled && (
                              <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
                                <label className="text-xs text-white/75">
                                  Час отправки (МСК):
                                </label>
                                <select
                                  value={settingsDraft.telegramDailyReportHour}
                                  onChange={(e) =>
                                    setSettingsDraft({
                                      ...settingsDraft,
                                      telegramDailyReportHour: Number(e.target.value) || 20,
                                    })
                                  }
                                  className="h-9 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                                >
                                  {[12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23].map((hr) => (
                                    <option key={hr} value={hr}>
                                      {String(hr).padStart(2, '0')}:00 МСК
                                    </option>
                                  ))}
                                </select>
                              </div>
                            )}
                          </div>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-3">
                            <label className="flex items-center justify-between gap-3 cursor-pointer">
                              <div>
                                <div className="text-sm font-medium text-white">
                                  Напоминать о доставке за 15 минут до времени заказа
                                </div>
                                <div className="text-xs text-white/60">
                                  Приходит в Telegram и MAX за 15 мин. до начала выбранного интервала (МСК)
                                </div>
                              </div>
                              <input
                                type="checkbox"
                                checked={settingsDraft.deliveryReminderEnabled}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    deliveryReminderEnabled: e.target.checked,
                                  })
                                }
                                className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                              />
                            </label>

                            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-white/10">
                              <label className="text-xs text-white/75">
                                Напоминать, если новый заказ не принят через:
                              </label>
                              <select
                                value={settingsDraft.maxReminderMinutes}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    maxReminderMinutes: Number(e.target.value) || 0,
                                  })
                                }
                                className="h-9 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              >
                                <option value={0}>Не напоминать</option>
                                <option value={5}>5 минут</option>
                                <option value={10}>10 минут</option>
                                <option value={15}>15 минут</option>
                                <option value={20}>20 минут</option>
                                <option value={30}>30 минут</option>
                              </select>
                            </div>
                          </div>
                        </div>

                        <div className="p-3.5 rounded-xl bg-[#FACC15]/10 border border-[#FACC15]/30 text-xs text-white/85 space-y-1.5">
                          <div className="font-semibold text-[#FACC15]">
                            Кнопки управления для владельца прямо в Telegram-боте
                          </div>
                          <p className="text-white/75 leading-relaxed">
                            Откройте чат с вашим ботом и отправьте <span className="font-mono text-white">/panel</span> (или <span className="font-mono text-white">/start</span>). Появятся быстрые кнопки: статистика за сегодня/вчера/неделю/месяц, активные заказы с переключением статусов, итоги дня, экстренная пауза и статус розыгрыша. Доступ строго только для чатов владельца.
                          </p>
                        </div>

                        <div className="pt-2 border-t border-white/10 space-y-2.5">
                          <div>
                            <h4 className="font-display text-base font-bold text-white">
                              MAX (опционально, только уведомления)
                            </h4>
                            <p className="text-xs text-white/60 mt-0.5">
                              Без отчётов и без кнопок управления — только новый заказ, отмена и напоминания. Требуется токен бота с business.max.ru.
                            </p>
                          </div>

                          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 cursor-pointer">
                            <div>
                              <div className="text-sm font-medium text-white">
                                Уведомлять в MAX о заказах, отменах и напоминаниях
                              </div>
                              <div className="text-xs text-white/60">
                                Пришёл заказ, отменён заказ, напоминание о непринятом заказе и за 15 мин. до доставки
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settingsDraft.maxNotifyNewOrders}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  maxNotifyNewOrders: e.target.checked,
                                })
                              }
                              className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                            />
                          </label>

                          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 cursor-pointer">
                            <div>
                              <div className="text-sm font-medium text-white">
                                Отправлять клиентам смену статуса в MAX-миниапп
                              </div>
                              <div className="text-xs text-white/60">
                                Уведомления «Принят», «В сборке», «В доставке», «Выполнен», «Отменён»
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settingsDraft.maxNotifyStatusChanges}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  maxNotifyStatusChanges: e.target.checked,
                                })
                              }
                              className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                            />
                          </label>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="block text-sm font-medium text-white">
                                Токен бота MAX (хранится только на сервере)
                              </label>
                              <span className="text-[11px] text-white/60">
                                {maxTokenInfo.hasToken
                                  ? `Подключён (${maxTokenInfo.maskedToken}${
                                      maxTokenInfo.source === 'env' ? ', из .env' : ', сохранён на сайте'
                                    })`
                                  : 'Токен пока не задан'}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="relative flex-1">
                                <input
                                  type={showMaxTokenInput ? 'text' : 'password'}
                                  value={maxTokenInput}
                                  onChange={(e) => setMaxTokenInput(e.target.value)}
                                  placeholder={
                                    maxTokenInfo.hasToken
                                      ? 'Оставьте пустым, чтобы сохранить текущий токен'
                                      : 'Вставьте токен бота MAX из business.max.ru'
                                  }
                                  autoComplete="off"
                                  className="w-full h-10 pl-3 pr-10 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowMaxTokenInput((v) => !v)}
                                  aria-label={showMaxTokenInput ? 'Скрыть токен' : 'Показать токен'}
                                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/55 hover:text-white cursor-pointer"
                                >
                                  {showMaxTokenInput ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>

                              {maxTokenInput.trim() && (
                                <button
                                  type="button"
                                  disabled={maxTokenSaving || saving}
                                  onClick={() => void handleSaveMaxTokenOnly()}
                                  className="px-3.5 h-10 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {maxTokenSaving ? 'Сохранение...' : 'Сохранить токен'}
                                </button>
                              )}

                              {maxTokenInfo.source === 'saved' && (
                                <button
                                  type="button"
                                  disabled={maxTokenSaving || saving}
                                  onClick={() => void handleClearMaxToken()}
                                  className="px-3.5 h-10 rounded-lg border border-red-500/35 bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500 hover:text-white disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  Удалить токен
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="block text-sm font-medium text-white">
                                ID получателей в MAX (через запятую)
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={maxChatsLoading}
                                  onClick={() => void handleFindMaxChats()}
                                  className="px-3 h-8 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                                >
                                  {maxChatsLoading ? 'Поиск...' : 'Найти ID из сообщений боту'}
                                </button>
                                <button
                                  type="button"
                                  disabled={maxTesting}
                                  onClick={() => void handleTestMaxNotification()}
                                  className="px-3 h-8 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 cursor-pointer"
                                >
                                  {maxTesting ? 'Отправка...' : 'Проверить'}
                                </button>
                              </div>
                            </div>
                            <input
                              type="text"
                              value={maxChatIdsDraft}
                              onChange={(e) => setMaxChatIdsDraft(e.target.value)}
                              placeholder="Например: 12345678, chat:-681234567890"
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs font-mono text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                            />
                            {maxDiscoveredChats.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {maxDiscoveredChats.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      const existing = maxChatIdsDraft
                                        .split(/[\s,;]+/)
                                        .map((s) => s.trim())
                                        .filter(Boolean);
                                      if (!existing.includes(item.id)) {
                                        const updated = [...existing, item.id].join(', ');
                                        setMaxChatIdsDraft(updated);
                                        void saveMaxNotificationsConfig({
                                          chatIdsOverride: updated,
                                          successMsg: 'ID получателя MAX сохранён',
                                        }).catch(() => {});
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-[11px] text-[#FACC15] hover:bg-[#FACC15]/20 cursor-pointer"
                                  >
                                    + {item.label} ({item.id})
                                  </button>
                                ))}
                              </div>
                            )}
                            {maxChatsHint && (
                              <p className="text-[11px] text-amber-300/90 leading-relaxed">
                                {maxChatsHint}
                              </p>
                            )}
                            <p className="text-[11px] text-white/55 leading-relaxed">
                              Возьмите токен на business.max.ru → Чат-боты → Настройки и вставьте в поле выше. Затем напишите боту в MAX любое сообщение, нажмите «Найти ID из сообщений боту», выберите свой ID и нажмите «Проверить» и «Сохранить уведомления».
                            </p>
                          </div>
                        </div>

                        {/* VK Community Notifications + Interactive DM Controls */}
                        <div className="pt-2 border-t border-white/10 space-y-2.5">
                          <div>
                            <h4 className="font-display text-base font-bold text-white">
                              ВКонтакте — уведомления и управление заказами в ЛС
                            </h4>
                            <p className="text-xs text-white/60 mt-0.5">
                              В личные сообщения приходят карточки заказов с кнопками смены статуса; в рабочую беседу, при отменах и напоминаниях — обычные текстовые уведомления.
                            </p>
                          </div>

                          <div className="p-3 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-1.5 text-[11px]">
                            <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span
                                className={
                                  vkCommunityTokenInfo.hasToken ? 'text-emerald-400' : 'text-amber-300'
                                }
                              >
                                Ключ: {vkCommunityTokenInfo.hasToken ? 'подключён' : 'не задан'}
                              </span>
                              <span
                                className={
                                  vkEffectivePeerIds.length > 0 ? 'text-emerald-400' : 'text-amber-300'
                                }
                              >
                                На сервере ID:{' '}
                                {vkEffectivePeerIds.length > 0
                                  ? vkEffectivePeerIds.join(', ')
                                  : 'не сохранены'}
                                {vkEnvChatIds.length > 0 ? ' (вкл. .env)' : ''}
                              </span>
                              <span
                                className={
                                  vkServerNotifyEnabled !== false ? 'text-emerald-400' : 'text-red-300'
                                }
                              >
                                Заказы в ВК:{' '}
                                {vkServerNotifyEnabled === false ? 'ВЫКЛЮЧЕНЫ на сервере' : 'включены'}
                              </span>
                            </div>
                            {vkDiagnostics && (
                              <div
                                className={`pt-1 border-t border-white/10 leading-relaxed ${
                                  vkDiagnostics.status === 'sent'
                                    ? 'text-emerald-300/90'
                                    : vkDiagnostics.status === 'partial' || vkDiagnostics.status === 'skipped'
                                      ? 'text-amber-300/95'
                                      : 'text-red-300/95'
                                }`}
                              >
                                <span className="text-white/55">
                                  Последняя попытка (
                                  {new Date(vkDiagnostics.at).toLocaleString('ru-RU', {
                                    timeZone: 'Europe/Moscow',
                                    day: '2-digit',
                                    month: '2-digit',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                  })}{' '}
                                  МСК):{' '}
                                </span>
                                {vkDiagnostics.summary}
                              </div>
                            )}
                          </div>

                          <label className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 cursor-pointer">
                            <div>
                              <div className="text-sm font-medium text-white">
                                Уведомлять в ВКонтакте о заказах, отменах и напоминаниях
                              </div>
                              <div className="text-xs text-white/60">
                                Новый заказ, отмена, напоминание о непринятом заказе и за 15 мин. до доставки
                              </div>
                            </div>
                            <input
                              type="checkbox"
                              checked={settingsDraft.vkNotifyNewOrders}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  vkNotifyNewOrders: e.target.checked,
                                })
                              }
                              className="w-4 h-4 accent-[#FACC15] cursor-pointer shrink-0"
                            />
                          </label>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="block text-sm font-medium text-white">
                                Ключ доступа сообщества ВК (хранится только на сервере)
                              </label>
                              <span className="text-[11px] text-white/60">
                                {vkCommunityTokenInfo.hasToken
                                  ? `Подключён (${vkCommunityTokenInfo.maskedToken}${
                                      vkCommunityTokenInfo.source === 'env'
                                        ? ', из .env'
                                        : ', сохранён на сайте'
                                    })`
                                  : 'Ключ пока не задан'}
                              </span>
                            </div>

                            <div className="flex flex-col sm:flex-row gap-2">
                              <div className="relative flex-1">
                                <input
                                  type={showVkCommunityTokenInput ? 'text' : 'password'}
                                  value={vkCommunityTokenInput}
                                  onChange={(e) => setVkCommunityTokenInput(e.target.value)}
                                  placeholder={
                                    vkCommunityTokenInfo.hasToken
                                      ? 'Оставьте пустым, чтобы сохранить текущий ключ'
                                      : 'Вставьте ключ сообщества ВК (с правом на сообщения)'
                                  }
                                  autoComplete="off"
                                  className="w-full h-10 pl-3 pr-10 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                                />
                                <button
                                  type="button"
                                  onClick={() => setShowVkCommunityTokenInput((v) => !v)}
                                  aria-label={
                                    showVkCommunityTokenInput ? 'Скрыть ключ' : 'Показать ключ'
                                  }
                                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/55 hover:text-white cursor-pointer"
                                >
                                  {showVkCommunityTokenInput ? (
                                    <EyeOff className="w-4 h-4" />
                                  ) : (
                                    <Eye className="w-4 h-4" />
                                  )}
                                </button>
                              </div>

                              {vkCommunityTokenInput.trim() && (
                                <button
                                  type="button"
                                  disabled={vkNotifyTokenSaving || saving}
                                  onClick={() => void handleSaveVkCommunityTokenOnly()}
                                  className="px-3.5 h-10 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {vkNotifyTokenSaving ? 'Сохранение...' : 'Сохранить ключ'}
                                </button>
                              )}

                              {vkCommunityTokenInfo.source === 'saved' && (
                                <button
                                  type="button"
                                  disabled={vkNotifyTokenSaving || saving}
                                  onClick={() => void handleClearVkCommunityToken()}
                                  className="px-3.5 h-10 rounded-lg border border-red-500/35 bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500 hover:text-white disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  Удалить ключ
                                </button>
                              )}
                            </div>
                          </div>

                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="block text-sm font-medium text-white">
                                ID получателей в ВКонтакте (через запятую)
                              </label>
                              <div className="flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  disabled={vkNotifyChatsLoading}
                                  onClick={() => void handleFindVkChats()}
                                  className="px-3 h-8 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/85 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                                >
                                  {vkNotifyChatsLoading ? 'Поиск...' : 'Найти ID из сообщений группе'}
                                </button>
                                <button
                                  type="button"
                                  disabled={vkNotifyTesting}
                                  onClick={() => void handleTestVkNotification('test')}
                                  className="px-3 h-8 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 cursor-pointer"
                                >
                                  {vkNotifyTesting ? 'Отправка...' : 'Проверить'}
                                </button>
                                <button
                                  type="button"
                                  disabled={vkNotifyTesting}
                                  onClick={() => void handleTestVkNotification('order')}
                                  className="px-3 h-8 rounded-lg border border-white/15 bg-[#171918] text-xs font-medium text-white/90 hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                                >
                                  Тест заказа
                                </button>
                              </div>
                            </div>
                            <div className="flex flex-col sm:flex-row gap-2">
                              <input
                                type="text"
                                value={vkNotifyChatIdsDraft}
                                onChange={(e) => setVkNotifyChatIdsDraft(e.target.value)}
                                onBlur={() => {
                                  if (vkNotifyChatIdsDraft.trim() !== vkSavedChatIds.trim()) {
                                    void handleSaveVkChatIdsOnly(true);
                                  }
                                }}
                                placeholder="Например: 123456789, 2000000001"
                                className="flex-1 h-10 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs font-mono text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                              />
                              {vkNotifyChatIdsDraft.trim() !== vkSavedChatIds.trim() && (
                                <button
                                  type="button"
                                  disabled={vkIdsSaving || saving}
                                  onClick={() => void handleSaveVkChatIdsOnly(false)}
                                  className="px-3.5 h-10 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 disabled:opacity-50 cursor-pointer shrink-0"
                                >
                                  {vkIdsSaving ? 'Сохранение...' : 'Сохранить ID'}
                                </button>
                              )}
                            </div>
                            {vkDiscoveredChats.length > 0 && (
                              <div className="flex flex-wrap gap-1.5 pt-1">
                                {vkDiscoveredChats.map((item) => (
                                  <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => {
                                      const existing = vkNotifyChatIdsDraft
                                        .split(/[\s,;]+/)
                                        .map((s) => s.trim())
                                        .filter(Boolean);
                                      if (!existing.includes(item.id)) {
                                        const updated = [...existing, item.id].join(', ');
                                        setVkNotifyChatIdsDraft(updated);
                                        setVkNotifyChatsHint('');
                                        void saveVkNotificationsConfig({
                                          chatIdsOverride: updated,
                                          successMsg: 'ID получателя ВК сохранён',
                                        }).catch((err) => {
                                          setVkNotifyChatsHint(
                                            err instanceof Error
                                              ? err.message
                                              : 'Не удалось сохранить ID ВК',
                                          );
                                        });
                                      }
                                    }}
                                    className="px-2.5 py-1 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-[11px] text-[#FACC15] hover:bg-[#FACC15]/20 cursor-pointer"
                                  >
                                    + {item.label} ({item.id})
                                  </button>
                                ))}
                              </div>
                            )}
                            {vkNotifyChatsHint && (
                              <p className="text-[11px] text-amber-300/90 leading-relaxed">
                                {vkNotifyChatsHint}
                              </p>
                            )}
                            <p className="text-[11px] text-white/55 leading-relaxed">
                              Для личных сообщений с кнопками управления: включите в группе <span className="text-white/80">Управление → Сообщения</span>, создайте ключ с правами <span className="font-mono text-white/85">messages</span> и <span className="font-mono text-white/85">manage</span>, а в разделе <span className="text-white/80">Работа с API → Long Poll API</span> включите Long Poll версии <span className="font-mono text-white/85">5.199</span> и отметьте событие <span className="font-mono text-white/85">message_event</span>. Для рабочей беседы (уведомления без кнопок): нажмите «+ Добавить в чат», назначьте группу администратором беседы, напишите туда с @упоминанием группы и нажмите «Найти ID из сообщений группе» (ID вида <span className="font-mono">2000000001</span>).
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleSendDailyTelegramReport()}
                            className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-white/15 bg-[#0C0D0D] text-xs font-semibold text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5" />
                            <span>Отправить отчёт сейчас</span>
                          </button>

                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{saving ? 'Сохранение...' : 'Сохранить уведомления'}</span>
                          </button>
                        </div>
                      </form>
                    )}

                    {/* Sub-tab 6: Анонс-баннер */}
                    {settingsSubTab === 'announcement' && (
                      <div className="border border-white/15 rounded-2xl p-5 bg-[#171918] space-y-5">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <h3 className="font-display text-lg font-semibold text-white">
                              Верхний анонс-баннер
                            </h3>
                            <p className="text-xs text-white/60 mt-1">
                              Отображает жёлтую полосу объявления над шапкой сайта для всех посетителей.
                            </p>
                          </div>
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              const nextEnabled = !settingsDraft.announcementEnabled;
                              const updated = {
                                ...settingsDraft,
                                announcementEnabled: nextEnabled,
                              };
                              setSettingsDraft(updated);
                              void handleSaveSettings(
                                updated,
                                nextEnabled
                                  ? 'Анонс-баннер включён на сайте'
                                  : 'Анонс-баннер отключён',
                              );
                            }}
                            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
                              settingsDraft.announcementEnabled
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40 hover:bg-emerald-500/30'
                                : 'bg-white/5 text-white/75 border-white/15 hover:border-[#FACC15]/50 hover:text-[#FACC15]'
                            }`}
                          >
                            {settingsDraft.announcementEnabled ? (
                              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                            ) : (
                              <PauseCircle className="w-4 h-4 text-white/50" />
                            )}
                            <span>
                              {settingsDraft.announcementEnabled ? 'Включён на сайте' : 'Выключен'}
                            </span>
                          </button>
                        </div>

                        {settingsDraft.announcementEnabled && (
                          <div className="rounded-lg overflow-hidden border border-[#FACC15]/40">
                            <div className="text-[11px] uppercase tracking-wider text-white/55 px-3 py-1 bg-[#0C0D0D]">
                              Предпросмотр на сайте
                            </div>
                            <div className="bg-gradient-to-r from-[#FACC15] via-[#EAB308] to-[#FACC15] text-[#0C0D0D] px-4 py-2 text-xs font-bold text-center flex items-center justify-center gap-2 flex-wrap">
                              <span>{settingsDraft.announcementText}</span>
                              {settingsDraft.announcementLinkUrl && (
                                <span className="inline-flex items-center gap-1 bg-[#0C0D0D] text-[#FACC15] px-2.5 py-0.5 rounded text-[11px] font-bold">
                                  {settingsDraft.announcementLinkText || 'Подробнее'}
                                </span>
                              )}
                            </div>
                          </div>
                        )}

                        <form
                          onSubmit={(e) => {
                            e.preventDefault();
                            void handleSaveSettings(
                              settingsDraft,
                              'Настройки анонс-баннера сохранены',
                            );
                          }}
                          className="space-y-4 pt-2 border-t border-white/10"
                        >
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Текст объявления
                            </label>
                            <input
                              type="text"
                              value={settingsDraft.announcementText}
                              onChange={(e) =>
                                setSettingsDraft({
                                  ...settingsDraft,
                                  announcementText: e.target.value,
                                })
                              }
                              placeholder="Например: 🔥 Горячие пельмени и бургеры на edaknd.ru"
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Текст кнопки
                              </label>
                              <input
                                type="text"
                                value={settingsDraft.announcementLinkText}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    announcementLinkText: e.target.value,
                                  })
                                }
                                placeholder="Перейти на edaknd.ru"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Ссылка (URL)
                              </label>
                              <input
                                type="url"
                                value={settingsDraft.announcementLinkUrl}
                                onChange={(e) =>
                                  setSettingsDraft({
                                    ...settingsDraft,
                                    announcementLinkUrl: e.target.value,
                                  })
                                }
                                placeholder="https://edaknd.ru"
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                          </div>

                          <div className="flex justify-end">
                            <button
                              type="submit"
                              disabled={saving}
                              className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                            >
                              <Check className="w-4 h-4" />
                              <span>{saving ? 'Сохранение...' : 'Сохранить баннер'}</span>
                            </button>
                          </div>
                        </form>
                      </div>
                    )}

                    {/* Sub-tab 7: Розыгрыши */}
                    {settingsSubTab === 'contest' && (
                      <div className="space-y-5">
                  {contestLoading && !contestDraft ? (
                    <div className="p-8 text-center text-sm text-white/60 bg-[#171918] border border-white/10 rounded-xl">
                      Загрузка настроек конкурса...
                    </div>
                  ) : contestDraft ? (
                    <>
                      {/* On/Off Switch Card */}
                      <div className="bg-[#171918] border border-white/15 rounded-xl p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
                              <Trophy className="w-5 h-5" />
                            </div>
                            <div>
                              <h3 className="font-display text-base font-semibold text-white">
                                Розыгрыш среди выполненных заказов
                              </h3>
                              <p className="text-xs text-white/65 mt-0.5">
                                Когда выключатель активен, на сайте появляется блок конкурса и покупатели видят условия, свои билеты и победителей.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              const next = { ...contestDraft, enabled: !contestDraft.enabled };
                              setContestDraft(next);
                              void handleSaveContest(
                                next,
                                next.enabled
                                  ? 'Конкурс включён на сайте'
                                  : 'Конкурс выключен',
                              );
                            }}
                            className={`relative inline-flex items-center gap-2.5 px-4 h-10 rounded-lg font-semibold text-xs transition-colors cursor-pointer shrink-0 ${
                              contestDraft.enabled
                                ? 'bg-[#FACC15] text-[#0C0D0D]'
                                : 'bg-white/10 text-white/75 hover:bg-white/15'
                            }`}
                          >
                            <span
                              className={`w-2.5 h-2.5 rounded-full ${
                                contestDraft.enabled ? 'bg-emerald-700' : 'bg-white/40'
                              }`}
                            />
                            <span>{contestDraft.enabled ? 'Конкурс ВКЛЮЧЁН' : 'Конкурс ВЫКЛЮЧЕН'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Configuration Form */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveContest(contestDraft);
                        }}
                        className="bg-[#171918] border border-white/15 rounded-xl p-5 space-y-4"
                      >
                        <div className="text-sm font-semibold text-[#FACC15] flex items-center gap-2">
                          <Gift className="w-4 h-4" />
                          <span>Параметры и даты проведения</span>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/75 mb-1.5">
                            Название розыгрыша
                          </label>
                          <input
                            type="text"
                            required
                            value={contestDraft.title}
                            onChange={(e) =>
                              setContestDraft({ ...contestDraft, title: e.target.value })
                            }
                            placeholder="Например: Розыгрыш призов среди заказов ПИКНИК"
                            className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/75 mb-1.5">
                            Что разыгрываем (описание приза и условий)
                          </label>
                          <textarea
                            rows={2}
                            value={contestDraft.prizeDescription}
                            onChange={(e) =>
                              setContestDraft({ ...contestDraft, prizeDescription: e.target.value })
                            }
                            placeholder="Например: Мясной набор к шашлыку и подарочные сертификаты на заказы!"
                            className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15] resize-y"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Дата старта (МСК)
                            </label>
                            <input
                              type="date"
                              required
                              value={contestDraft.startDate}
                              onChange={(e) =>
                                setContestDraft({ ...contestDraft, startDate: e.target.value })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Дата окончания (МСК)
                            </label>
                            <input
                              type="date"
                              required
                              value={contestDraft.endDate}
                              onChange={(e) =>
                                setContestDraft({ ...contestDraft, endDate: e.target.value })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Количество победителей (от 1 до 20)
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={contestDraft.winnersCount}
                                onChange={(e) =>
                                  setContestDraft({
                                    ...contestDraft,
                                    winnersCount: Math.max(1, Math.min(20, Number(e.target.value) || 1)),
                                  })
                                }
                                className="w-24 h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                              <div className="flex items-center gap-1">
                                {[1, 2, 3, 5].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() =>
                                      setContestDraft({ ...contestDraft, winnersCount: n })
                                    }
                                    className={`px-2.5 h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                                      contestDraft.winnersCount === n
                                        ? 'border-[#FACC15] bg-[#FACC15]/20 text-[#FACC15]'
                                        : 'border-white/15 bg-[#0C0D0D] text-white/70 hover:text-white'
                                    }`}
                                  >
                                    {n}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Мин. сумма заказа для участия (₽, 0 = любая)
                            </label>
                            <input
                              type="number"
                              min={0}
                              step={100}
                              value={contestDraft.minOrderTotal}
                              onChange={(e) =>
                                setContestDraft({
                                  ...contestDraft,
                                  minOrderTotal: Math.max(0, Number(e.target.value) || 0),
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Принцип начисления шансов (билетов)
                            </label>
                            <select
                              value={contestDraft.ticketMode}
                              onChange={(e) =>
                                setContestDraft({
                                  ...contestDraft,
                                  ticketMode:
                                    e.target.value === 'per_step' ? 'per_step' : 'per_order',
                                })
                              }
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            >
                              <option value="per_order">1 выполненный заказ = 1 билет (равные шансы)</option>
                              <option value="per_step">1 билет за каждые N ₽ в чеке</option>
                            </select>
                          </div>

                          {contestDraft.ticketMode === 'per_step' && (
                            <div>
                              <label className="block text-xs font-medium text-white/75 mb-1.5">
                                Шаг для 1 билета (₽)
                              </label>
                              <input
                                type="number"
                                min={100}
                                step={100}
                                value={contestDraft.ticketStepAmount}
                                onChange={(e) =>
                                  setContestDraft({
                                    ...contestDraft,
                                    ticketStepAmount: Math.max(100, Number(e.target.value) || 1000),
                                  })
                                }
                                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                            </div>
                          )}
                        </div>

                        <label className="flex items-center gap-2.5 text-xs text-white/85 pt-1 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={contestDraft.showPublicWinners}
                            onChange={(e) =>
                              setContestDraft({
                                ...contestDraft,
                                showPublicWinners: e.target.checked,
                              })
                            }
                            className="w-4 h-4 accent-[#FACC15]"
                          />
                          <span>
                            Показывать список победителей на сайте (только номер заказа, имя и последние 4 цифры телефона)
                          </span>
                        </label>

                        <div className="flex justify-end pt-2 border-t border-white/10">
                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{saving ? 'Сохранение...' : 'Сохранить настройки конкурса'}</span>
                          </button>
                        </div>
                      </form>

                      {/* Eligible participants & Draw controls */}
                      <div className="bg-[#171918] border border-white/15 rounded-xl p-5 space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <h4 className="text-sm font-semibold text-white flex items-center gap-2">
                              <Ticket className="w-4 h-4 text-[#FACC15]" />
                              <span>Участники и проведение розыгрыша</span>
                            </h4>
                            <p className="text-xs text-white/60 mt-0.5">
                              В базу попадают только заказы со статусом «Выполнен» или «Завершён» за выбранный период.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => void fetchAdminContest()}
                            disabled={contestLoading}
                            className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white/80 hover:border-[#FACC15]/50 hover:text-[#FACC15] cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${contestLoading ? 'animate-spin' : ''}`} />
                            <span>Пересчитать</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                          <div className="rounded-lg border border-white/10 bg-[#0C0D0D] p-3">
                            <div className="text-[11px] text-white/55">Подходящих заказов</div>
                            <div className="text-xl font-bold text-white tabular-nums mt-0.5">
                              {contestStats.eligibleOrdersCount}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/10 bg-[#0C0D0D] p-3">
                            <div className="text-[11px] text-white/55">Всего билетов в пуле</div>
                            <div className="text-xl font-bold text-[#FACC15] tabular-nums mt-0.5">
                              {contestStats.totalTickets}
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/10 bg-[#0C0D0D] p-3">
                            <div className="text-[11px] text-white/55">Будет выбрано мест</div>
                            <div className="text-xl font-bold text-emerald-400 tabular-nums mt-0.5">
                              {Math.min(contestDraft.winnersCount, contestStats.eligibleOrdersCount)}
                            </div>
                          </div>
                        </div>

                        {contestStats.eligiblePreview.length > 0 && (
                          <div className="rounded-lg border border-white/10 bg-[#0C0D0D] overflow-hidden">
                            <button
                              type="button"
                              onClick={() => setShowEligibleList((v) => !v)}
                              className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-medium text-white/80 hover:text-white cursor-pointer"
                            >
                              <span>
                                Список заказов-участников ({contestStats.eligibleOrdersCount})
                              </span>
                              {showEligibleList ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                            {showEligibleList && (
                              <div className="max-h-56 overflow-y-auto border-t border-white/10 divide-y divide-white/10 text-xs">
                                {contestStats.eligiblePreview.map((ord) => (
                                  <div
                                    key={ord.id}
                                    className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
                                  >
                                    <div className="min-w-0">
                                      <span className="font-semibold text-white">
                                        {ord.orderNumber}
                                      </span>{' '}
                                      <span className="text-white/75">— {ord.customerName}</span>{' '}
                                      <span className="text-white/50">({ord.phone})</span>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0 tabular-nums">
                                      <span className="text-white/70">{formatPrice(ord.total)}</span>
                                      <span className="px-2 py-0.5 rounded bg-[#FACC15]/15 text-[#FACC15] font-semibold">
                                        {ord.tickets}{' '}
                                        {pluralizeRu(ord.tickets, 'билет', 'билета', 'билетов')}
                                      </span>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
                          <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={contestSendTelegramOnDraw}
                              onChange={(e) => setContestSendTelegramOnDraw(e.target.checked)}
                              className="w-4 h-4 accent-[#FACC15]"
                            />
                            <span>Сразу отправить список победителей в Telegram</span>
                          </label>

                          <button
                            type="button"
                            disabled={contestDrawing || contestStats.eligibleOrdersCount === 0}
                            onClick={() => void handleRunContestDraw()}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-bold hover:bg-[#EAB308] disabled:opacity-45 cursor-pointer"
                          >
                            <Trophy className="w-4 h-4" />
                            <span>
                              {contestDrawing
                                ? 'Выбираем победителей...'
                                : contestDraft.lastDraw
                                  ? 'Переиграть (выбрать новых победителей)'
                                  : 'Провести розыгрыш'}
                            </span>
                          </button>
                        </div>
                      </div>

                      {/* Current Winners Result Card */}
                      {contestDraft.lastDraw && contestDraft.lastDraw.winners.length > 0 && (
                        <div className="bg-[#171918] border border-emerald-500/35 rounded-xl p-5 space-y-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-semibold text-emerald-300 flex items-center gap-2">
                                <Trophy className="w-4 h-4" />
                                <span>Текущие победители розыгрыша</span>
                              </h4>
                              <p className="text-[11px] text-white/55 mt-0.5">
                                Проведён:{' '}
                                {new Intl.DateTimeFormat('ru-RU', {
                                  dateStyle: 'medium',
                                  timeStyle: 'short',
                                }).format(new Date(contestDraft.lastDraw.drawnAt))}{' '}
                                · Участвовало заказов: {contestDraft.lastDraw.eligibleOrdersCount}
                              </p>
                            </div>
                          </div>

                          <div className="space-y-2">
                            {contestDraft.lastDraw.winners.map((w) => (
                              <div
                                key={`${w.place}_${w.orderNumber}`}
                                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/10 bg-[#0C0D0D] px-3.5 py-2.5 text-xs"
                              >
                                <div className="flex items-center gap-3 min-w-0">
                                  <span className="w-7 h-7 rounded-lg bg-[#FACC15] text-[#0C0D0D] font-bold flex items-center justify-center shrink-0">
                                    {w.place}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-semibold text-white">
                                      Заказ {w.orderNumber} — {w.customerName || w.maskedName}
                                    </div>
                                    {w.phone && (
                                      <a
                                        href={`tel:${w.phone.replace(/[^\d+]/g, '')}`}
                                        className="text-[11px] text-[#FACC15] hover:underline"
                                      >
                                        {w.phone}
                                      </a>
                                    )}
                                  </div>
                                </div>
                                <div className="font-semibold text-white tabular-nums">
                                  {formatPrice(w.total)}
                                </div>
                              </div>
                            ))}
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleSendContestToTelegram()}
                              className="inline-flex items-center gap-2 px-4 h-9 rounded-lg border border-[#FACC15]/45 bg-[#FACC15]/10 text-xs font-semibold text-[#FACC15] hover:bg-[#FACC15] hover:text-[#0C0D0D] disabled:opacity-50 cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>Отправить итоги в Telegram</span>
                            </button>

                            {!confirmResetDraw ? (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => setConfirmResetDraw(true)}
                                className="inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg border border-red-500/35 bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500 hover:text-white cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                                <span>Сбросить итоги</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={saving}
                                  onClick={() => void handleResetContestDraw()}
                                  className="px-3 h-9 rounded-lg bg-red-500 text-white text-xs font-semibold hover:bg-red-600 cursor-pointer"
                                >
                                  Подтвердить сброс
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmResetDraw(false)}
                                  className="px-3 h-9 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white/80 hover:text-white cursor-pointer"
                                >
                                  Отмена
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Draw History */}
                      {contestDraft.drawHistory && contestDraft.drawHistory.length > 0 && (
                        <div className="bg-[#171918] border border-white/15 rounded-xl overflow-hidden">
                          <button
                            type="button"
                            onClick={() => setShowDrawHistory((v) => !v)}
                            className="w-full px-5 py-3.5 flex items-center justify-between text-xs font-semibold text-white/80 hover:text-white cursor-pointer"
                          >
                            <span>Архив проведённых розыгрышей ({contestDraft.drawHistory.length})</span>
                            {showDrawHistory ? (
                              <ChevronUp className="w-4 h-4" />
                            ) : (
                              <ChevronDown className="w-4 h-4" />
                            )}
                          </button>
                          {showDrawHistory && (
                            <div className="border-t border-white/10 divide-y divide-white/10">
                              {contestDraft.drawHistory.map((h) => (
                                <div key={h.id} className="p-4 space-y-2 text-xs">
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <span className="font-semibold text-white">{h.title}</span>
                                    <span className="text-white/50">
                                      {new Intl.DateTimeFormat('ru-RU', {
                                        dateStyle: 'short',
                                        timeStyle: 'short',
                                      }).format(new Date(h.drawnAt))}{' '}
                                      · {h.startDate} — {h.endDate}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {h.winners.map((w) => (
                                      <span
                                        key={`${h.id}_${w.place}`}
                                        className="px-2.5 py-1 rounded-md bg-[#0C0D0D] border border-white/10 text-white/85"
                                      >
                                        #{w.place} {w.orderNumber} ({w.customerName || w.maskedName})
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-8 text-center text-sm text-white/60 bg-[#171918] border border-white/10 rounded-xl">
                      Не удалось загрузить настройки конкурса.
                    </div>
                  )}
                      </div>
                    )}

                    {/* Sub-tab 8: ВКонтакте */}
                    {settingsSubTab === 'vk' && (
                      <div className="space-y-5">
                  {vkLoading && !vkDraft ? (
                    <div className="p-8 text-center text-sm text-white/60 bg-[#171918] border border-white/10 rounded-xl">
                      Загрузка настроек ленты ВКонтакте...
                    </div>
                  ) : vkDraft ? (
                    <>
                      {/* Toggle Card */}
                      <div className="bg-[#171918] border border-white/15 rounded-xl p-5">
                        <div className="flex flex-wrap items-center justify-between gap-4">
                          <div className="flex items-start gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/40 flex items-center justify-center text-[#FACC15] shrink-0">
                              <Newspaper className="w-5 h-5" />
                            </div>
                            <div>
                              <h3 className="font-display text-base font-semibold text-white">
                                Слайдер постов из группы ВКонтакте
                              </h3>
                              <p className="text-xs text-white/65 mt-0.5">
                                Автоматически подгружает свежие публикации с фото и текстом на сайт и открывает их в удобном окне.
                              </p>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => {
                              const next = { ...vkDraft, enabled: !vkDraft.enabled };
                              setVkDraft(next);
                              void handleSaveVk(next, {
                                customMsg: next.enabled
                                  ? 'Блок постов ВКонтакте включён на сайте'
                                  : 'Блок постов ВКонтакте скрыт с сайта',
                              });
                            }}
                            className={`inline-flex items-center gap-2 px-4 h-10 rounded-lg font-semibold text-xs transition-colors cursor-pointer shrink-0 ${
                              vkDraft.enabled
                                ? 'bg-[#FACC15] text-[#0C0D0D]'
                                : 'bg-white/10 text-white/75 hover:bg-white/15'
                            }`}
                          >
                            <span>{vkDraft.enabled ? 'Лента ВКЛЮЧЕНА' : 'Лента ВЫКЛЮЧЕНА'}</span>
                          </button>
                        </div>
                      </div>

                      {/* Connection & Settings Form */}
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          void handleSaveVk(vkDraft);
                        }}
                        className="bg-[#171918] border border-white/15 rounded-xl p-5 space-y-4"
                      >
                        <div className="text-sm font-semibold text-[#FACC15] flex items-center gap-2">
                          <KeyRound className="w-4 h-4" />
                          <span>Подключение группы и параметры слайдера</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Короткое имя или ссылка на группу ВК
                            </label>
                            <input
                              type="text"
                              required
                              value={vkDraft.groupDomain}
                              onChange={(e) =>
                                setVkDraft({ ...vkDraft, groupDomain: e.target.value })
                              }
                              placeholder="piknik_knd"
                              className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                            />
                          </div>

                          <div>
                            <label className="block text-xs font-medium text-white/75 mb-1.5">
                              Количество постов в слайдере (2–12)
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="number"
                                min={2}
                                max={12}
                                value={vkDraft.postsCount}
                                onChange={(e) =>
                                  setVkDraft({
                                    ...vkDraft,
                                    postsCount: Math.max(2, Math.min(12, Number(e.target.value) || 6)),
                                  })
                                }
                                className="w-20 h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                              />
                              <div className="flex items-center gap-1">
                                {[3, 4, 6, 9].map((n) => (
                                  <button
                                    key={n}
                                    type="button"
                                    onClick={() => setVkDraft({ ...vkDraft, postsCount: n })}
                                    className={`px-2.5 h-9 rounded-lg border text-xs font-semibold cursor-pointer ${
                                      vkDraft.postsCount === n
                                        ? 'border-[#FACC15] bg-[#FACC15]/20 text-[#FACC15]'
                                        : 'border-white/15 bg-[#0C0D0D] text-white/70 hover:text-white'
                                    }`}
                                  >
                                    {n}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-medium text-white/75 mb-1.5">
                            Заголовок раздела на сайте
                          </label>
                          <input
                            type="text"
                            required
                            value={vkDraft.sectionTitle}
                            onChange={(e) =>
                              setVkDraft({ ...vkDraft, sectionTitle: e.target.value })
                            }
                            placeholder="Новости и акции из нашей группы ВКонтакте"
                            className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                          />
                        </div>

                        <div className="space-y-2 pt-1">
                          <label className="flex items-center gap-2.5 text-xs text-white/85 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={vkDraft.onlyWithPhotos}
                              onChange={(e) =>
                                setVkDraft({ ...vkDraft, onlyWithPhotos: e.target.checked })
                              }
                              className="w-4 h-4 accent-[#FACC15]"
                            />
                            <span>Показывать только посты с фотографиями или видео</span>
                          </label>

                          <label className="flex items-center gap-2.5 text-xs text-white/85 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={vkDraft.includeReposts}
                              onChange={(e) =>
                                setVkDraft({ ...vkDraft, includeReposts: e.target.checked })
                              }
                              className="w-4 h-4 accent-[#FACC15]"
                            />
                            <span>Включать репосты с других страниц</span>
                          </label>
                        </div>

                        {/* Service Token Input */}
                        <div className="pt-3 border-t border-white/10 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <label className="text-xs font-medium text-white/85">
                              Сервисный ключ доступа ВКонтакте (хранится только на сервере)
                            </label>
                            <span className="text-[11px] text-white/60">
                              {vkTokenInfo.hasToken
                                ? `Подключён (${vkTokenInfo.maskedToken}${
                                    vkTokenInfo.source === 'env' ? ', из .env' : ', сохранён в админке'
                                  })`
                                : 'Ключ пока не задан'}
                            </span>
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <div className="relative flex-1">
                              <input
                                type={showVkTokenInput ? 'text' : 'password'}
                                value={vkTokenInput}
                                onChange={(e) => setVkTokenInput(e.target.value)}
                                placeholder={
                                  vkTokenInfo.hasToken
                                    ? 'Оставьте пустым, чтобы сохранить текущий ключ'
                                    : 'Вставьте сервисный ключ доступа ВК'
                                }
                                autoComplete="off"
                                className="w-full h-10 pl-3 pr-10 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                              />
                              <button
                                type="button"
                                onClick={() => setShowVkTokenInput((v) => !v)}
                                aria-label={showVkTokenInput ? 'Скрыть ключ' : 'Показать ключ'}
                                className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-white/55 hover:text-white cursor-pointer"
                              >
                                {showVkTokenInput ? (
                                  <EyeOff className="w-4 h-4" />
                                ) : (
                                  <Eye className="w-4 h-4" />
                                )}
                              </button>
                            </div>

                            {vkTokenInfo.source === 'saved' && (
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() =>
                                  void handleSaveVk(vkDraft, {
                                    clearToken: true,
                                    customMsg: 'Сохранённый ключ ВКонтакте удалён',
                                  })
                                }
                                className="px-3.5 h-10 rounded-lg border border-red-500/35 bg-red-500/10 text-xs font-medium text-red-300 hover:bg-red-500 hover:text-white cursor-pointer shrink-0"
                              >
                                Удалить ключ
                              </button>
                            )}
                          </div>
                        </div>

                        {vkMeta.lastError && (
                          <div className="p-3 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-red-200">
                            {vkMeta.lastError}
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
                          <button
                            type="button"
                            disabled={vkLoading}
                            onClick={() => void handleRefreshVkPostsNow()}
                            className="inline-flex items-center gap-1.5 px-4 h-10 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white/85 hover:border-[#FACC15]/50 hover:text-[#FACC15] cursor-pointer"
                          >
                            <RefreshCw className={`w-3.5 h-3.5 ${vkLoading ? 'animate-spin' : ''}`} />
                            <span>Обновить посты из ВК</span>
                          </button>

                          <button
                            type="submit"
                            disabled={saving}
                            className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                            <span>{saving ? 'Сохранение...' : 'Сохранить и обновить'}</span>
                          </button>
                        </div>
                      </form>

                      {/* Loaded Posts Preview & Visibility Control */}
                      <div className="bg-[#171918] border border-white/15 rounded-xl p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-semibold text-white">
                              Загруженные посты ({vkPreviewPosts.length})
                            </h4>
                            <p className="text-[11px] text-white/55 mt-0.5">
                              {vkMeta.groupName} · Можно скрывать отдельные публикации с сайта.
                            </p>
                          </div>
                          <a
                            href={vkMeta.groupUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-[#FACC15] hover:underline"
                          >
                            <span>Открыть группу</span>
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        </div>

                        {vkPreviewPosts.length === 0 ? (
                          <div className="p-4 rounded-lg bg-[#0C0D0D] border border-white/10 text-xs text-white/60">
                            {vkTokenInfo.hasToken
                              ? 'Нет подходящих постов для отображения по текущим фильтрам.'
                              : 'Вставьте сервисный ключ доступа ВКонтакте выше и нажмите «Сохранить и обновить».'}
                          </div>
                        ) : (
                          <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                            {vkPreviewPosts.slice(0, 15).map((post) => {
                              const isHidden = vkDraft.hiddenPostIds.includes(post.id);
                              const thumb = post.photos[0] || post.videoPreview || '';
                              return (
                                <div
                                  key={post.id}
                                  className={`rounded-lg border p-3 flex items-start justify-between gap-3 text-xs ${
                                    isHidden
                                      ? 'border-white/10 bg-[#0C0D0D]/50 opacity-60'
                                      : 'border-white/10 bg-[#0C0D0D]'
                                  }`}
                                >
                                  <div className="flex items-start gap-3 min-w-0">
                                    {thumb && (
                                      <ResilientImage
                                        src={thumb}
                                        alt=""
                                        className="w-14 h-14 rounded-lg object-cover border border-white/10 shrink-0"
                                      />
                                    )}
                                    <div className="min-w-0 space-y-1">
                                      <div className="text-[11px] text-white/50 tabular-nums">
                                        {new Intl.DateTimeFormat('ru-RU', {
                                          day: 'numeric',
                                          month: 'short',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        }).format(new Date(post.date * 1000))}
                                        {post.isPinned ? ' · Закреплён' : ''}
                                        {post.photos.length > 0 ? ` · ${post.photos.length} фото` : ''}
                                      </div>
                                      <p className="text-white/85 line-clamp-2 leading-relaxed">
                                        {post.text || '(Без текста)'}
                                      </p>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    disabled={saving}
                                    onClick={() => {
                                      const nextHidden = isHidden
                                        ? vkDraft.hiddenPostIds.filter((id) => id !== post.id)
                                        : [...vkDraft.hiddenPostIds, post.id];
                                      const nextCfg = { ...vkDraft, hiddenPostIds: nextHidden };
                                      setVkDraft(nextCfg);
                                      void handleSaveVk(nextCfg, {
                                        customMsg: isHidden
                                          ? 'Пост снова отображается на сайте'
                                          : 'Пост скрыт с сайта',
                                      });
                                    }}
                                    className={`px-3 h-8 rounded-lg border text-[11px] font-medium shrink-0 cursor-pointer ${
                                      isHidden
                                        ? 'border-[#FACC15]/40 bg-[#FACC15]/10 text-[#FACC15]'
                                        : 'border-white/15 bg-[#171918] text-white/75 hover:text-white'
                                    }`}
                                  >
                                    {isHidden ? 'Показать' : 'Скрыть'}
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="p-8 text-center text-sm text-white/60 bg-[#171918] border border-white/10 rounded-xl">
                      Не удалось загрузить настройки ВКонтакте.
                    </div>
                  )}
                      </div>
                    )}

                    {/* Sub-tab 9: Рассылка в Telegram и MAX */}
                    {settingsSubTab === 'broadcast' && (
                      <div className="space-y-4">
                        <div className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-5">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div>
                              <h3 className="font-display text-xl font-bold text-white">
                                Рассылка пользователям Telegram и MAX
                              </h3>
                              <p className="text-xs sm:text-sm text-white/60 mt-1">
                                Отправляйте акции, новинки и объявления клиентам в оба мессенджера с текстом и картинкой.
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={broadcastLoading}
                              onClick={() => void fetchBroadcastRecipients(adminTokenRef.current)}
                              className="inline-flex items-center gap-1.5 px-3 h-9 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white/85 hover:border-[#FACC15]/50 hover:text-[#FACC15] disabled:opacity-50 cursor-pointer"
                            >
                              <RefreshCw className={`w-3.5 h-3.5 ${broadcastLoading ? 'animate-spin' : ''}`} />
                              <span>Обновить базу</span>
                            </button>
                          </div>

                          {/* Audience stats */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-xs text-white/60">Получатели в Telegram</div>
                                <div className="text-xl font-bold text-white mt-0.5 tabular-nums">
                                  {broadcastAudience.telegramCount}
                                </div>
                                <div className="text-[11px] text-white/45 mt-0.5">
                                  {broadcastAudience.telegramConfigured
                                    ? `Админов для теста: ${broadcastAudience.adminTelegramCount}`
                                    : 'Бот Telegram не настроен'}
                                </div>
                              </div>
                              <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#171918]">
                                <input
                                  type="checkbox"
                                  checked={broadcastSendTg}
                                  onChange={(e) => setBroadcastSendTg(e.target.checked)}
                                  className="w-4 h-4 accent-[#FACC15] cursor-pointer"
                                />
                                <span>Отправлять</span>
                              </label>
                            </div>

                            <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 flex items-center justify-between gap-3">
                              <div>
                                <div className="text-xs text-white/60">Получатели в MAX</div>
                                <div className="text-xl font-bold text-white mt-0.5 tabular-nums">
                                  {broadcastAudience.maxCount}
                                </div>
                                <div className="text-[11px] text-white/45 mt-0.5">
                                  {broadcastAudience.maxConfigured
                                    ? `Админов для теста: ${broadcastAudience.adminMaxCount}`
                                    : 'Добавьте токен MAX во вкладке «Уведомления»'}
                                </div>
                              </div>
                              <label className="flex items-center gap-2 text-xs font-medium text-white cursor-pointer select-none px-2.5 py-1.5 rounded-lg border border-white/10 bg-[#171918]">
                                <input
                                  type="checkbox"
                                  checked={broadcastSendMax}
                                  onChange={(e) => setBroadcastSendMax(e.target.checked)}
                                  className="w-4 h-4 accent-[#FACC15] cursor-pointer"
                                />
                                <span>Отправлять</span>
                              </label>
                            </div>
                          </div>

                          {/* Message text */}
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <label className="text-xs font-medium text-white/80">
                                Текст сообщения
                              </label>
                              <span className="text-[11px] text-white/45 tabular-nums">
                                {broadcastText.length} симв.
                              </span>
                            </div>
                            <textarea
                              rows={5}
                              value={broadcastText}
                              onChange={(e) => setBroadcastText(e.target.value)}
                              placeholder="Например: 🔥 В эти выходные скидка 15% на свежие пельмени и шашлык! Оформляйте заказ на edaknd.ru"
                              className="w-full p-3 rounded-xl border border-white/15 bg-[#0C0D0D] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15] resize-y"
                            />
                          </div>

                          {/* Image attachment */}
                          <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <label className="text-xs font-medium text-white/85">
                                Изображение (необязательно)
                              </label>
                              <div className="flex items-center gap-2">
                                <label className="inline-flex items-center gap-1.5 px-3 h-8 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 text-xs font-medium text-[#FACC15] hover:bg-[#FACC15]/20 cursor-pointer">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>{broadcastImageUploading ? 'Загрузка...' : 'Загрузить фото'}</span>
                                  <input
                                    type="file"
                                    accept="image/png,image/jpeg,image/webp,image/gif"
                                    disabled={broadcastImageUploading}
                                    onChange={(e) => void handleUploadBroadcastImage(e)}
                                    className="sr-only"
                                  />
                                </label>
                                {broadcastImageUrl && (
                                  <button
                                    type="button"
                                    onClick={() => setBroadcastImageUrl('')}
                                    className="inline-flex items-center gap-1 px-2.5 h-8 rounded-lg border border-red-500/35 bg-red-500/10 text-xs text-red-300 hover:bg-red-500 hover:text-white cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                    <span>Убрать</span>
                                  </button>
                                )}
                              </div>
                            </div>

                            <input
                              type="text"
                              value={broadcastImageUrl}
                              onChange={(e) => setBroadcastImageUrl(e.target.value)}
                              placeholder="Или вставьте https:// ссылку на картинку"
                              className="w-full h-9 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                            />

                            {broadcastImageUrl.trim() && (
                              <div className="pt-1">
                                <ResilientImage
                                  src={broadcastImageUrl.trim()}
                                  alt="Предпросмотр картинки для рассылки"
                                  className="max-h-52 rounded-xl border border-white/15 object-contain bg-[#171918]"
                                />
                              </div>
                            )}
                          </div>

                          <label className="flex items-center gap-2.5 text-xs text-white/80 cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={broadcastIncludeAdmins}
                              onChange={(e) => setBroadcastIncludeAdmins(e.target.checked)}
                              className="w-4 h-4 accent-[#FACC15]"
                            />
                            <span>Также отправить копию в чаты администраторов при общей рассылке</span>
                          </label>

                          {broadcastStatusNote && (
                            <div className="p-3 rounded-xl border border-[#FACC15]/35 bg-[#FACC15]/10 text-xs text-[#FACC15]">
                              {broadcastStatusNote}
                            </div>
                          )}

                          {/* Action buttons */}
                          {!broadcastConfirmAll ? (
                            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                              <button
                                type="button"
                                disabled={
                                  broadcastSending ||
                                  broadcastImageUploading ||
                                  (!broadcastText.trim() && !broadcastImageUrl.trim()) ||
                                  (!broadcastSendTg && !broadcastSendMax)
                                }
                                onClick={() => void handleSendBroadcast('test')}
                                className="inline-flex items-center gap-2 px-4 h-10 rounded-xl border border-white/15 bg-[#0C0D0D] text-xs font-semibold text-white hover:border-[#FACC15]/60 hover:text-[#FACC15] disabled:opacity-45 cursor-pointer"
                              >
                                <Send className="w-3.5 h-3.5" />
                                <span>{broadcastSending ? 'Отправка...' : 'Тест себе (админам)'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={
                                  broadcastSending ||
                                  broadcastImageUploading ||
                                  (!broadcastText.trim() && !broadcastImageUrl.trim()) ||
                                  (!broadcastSendTg && !broadcastSendMax)
                                }
                                onClick={() => setBroadcastConfirmAll(true)}
                                className="inline-flex items-center gap-2 px-5 h-10 rounded-xl bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-45 cursor-pointer"
                              >
                                <Megaphone className="w-4 h-4" />
                                <span>
                                  Отправить клиентам (
                                  {(broadcastSendTg ? broadcastAudience.telegramCount : 0) +
                                    (broadcastSendMax ? broadcastAudience.maxCount : 0)}
                                  )
                                </span>
                              </button>
                            </div>
                          ) : (
                            <div className="p-3.5 rounded-xl border border-amber-400/40 bg-amber-500/10 flex flex-wrap items-center justify-between gap-3">
                              <div className="text-xs text-amber-200 leading-relaxed">
                                Подтвердите массовую отправку:{' '}
                                {broadcastSendTg ? `Telegram (${broadcastAudience.telegramCount})` : ''}
                                {broadcastSendTg && broadcastSendMax ? ' и ' : ''}
                                {broadcastSendMax ? `MAX (${broadcastAudience.maxCount})` : ''}.
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={broadcastSending}
                                  onClick={() => setBroadcastConfirmAll(false)}
                                  className="px-3.5 h-9 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white/80 hover:text-white cursor-pointer"
                                >
                                  Отмена
                                </button>
                                <button
                                  type="button"
                                  disabled={broadcastSending}
                                  onClick={() => void handleSendBroadcast('all')}
                                  className="px-4 h-9 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-xs font-bold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
                                >
                                  {broadcastSending ? 'Отправка...' : 'Да, отправить всем'}
                                </button>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* Recent broadcasts history */}
                        {broadcastAudience.history.length > 0 && (
                          <div className="border border-white/15 rounded-2xl p-4 sm:p-5 bg-[#171918] space-y-3">
                            <h4 className="text-sm font-semibold text-white">
                              Последние рассылки
                            </h4>
                            <div className="space-y-2.5">
                              {broadcastAudience.history.map((item) => (
                                <div
                                  key={item.id}
                                  className="p-3 rounded-xl bg-[#0C0D0D] border border-white/10 flex items-start gap-3 text-xs"
                                >
                                  {item.imageUrl && (
                                    <ResilientImage
                                      src={item.imageUrl}
                                      alt=""
                                      className="w-12 h-12 rounded-lg object-cover border border-white/10 shrink-0"
                                    />
                                  )}
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-white/55 tabular-nums">
                                      <span>
                                        {new Intl.DateTimeFormat('ru-RU', {
                                          day: 'numeric',
                                          month: 'short',
                                          hour: '2-digit',
                                          minute: '2-digit',
                                        }).format(new Date(item.createdAt))}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-semibold ${
                                          item.isTest
                                            ? 'bg-white/10 text-white/75'
                                            : 'bg-[#FACC15]/15 text-[#FACC15]'
                                        }`}
                                      >
                                        {item.isTest ? 'Тест' : 'Рассылка'}
                                      </span>
                                      {item.channels.telegram && (
                                        <span>
                                          TG: {item.telegramSent}/{item.telegramTargeted}
                                        </span>
                                      )}
                                      {item.channels.max && (
                                        <span>
                                          MAX: {item.maxSent}/{item.maxTargeted}
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-white/85 line-clamp-2 leading-relaxed">
                                      {item.text || '(Только изображение)'}
                                    </p>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </>
        )}
      </div>

      {/* Product Edit / Create Submodal */}
      {authenticated && editingProduct && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75"
          onClick={() => setEditingProduct(null)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#FACC15]">
                {isNewProduct ? 'Новый товар' : 'Редактировать товар'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="p-1.5 rounded-lg text-white/65 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
              <div className="text-xs font-medium text-white/75">Фотография товара</div>
              <div className="flex items-center gap-4">
                <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#171918] border border-white/15 shrink-0">
                  <ResilientImage
                    src={editingProduct.image || ''}
                    alt={editingProduct.name || 'Фото'}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#FACC15]/40 bg-[#171918] text-xs font-medium text-[#FACC15] hover:bg-[#FACC15] hover:text-[#0C0D0D] transition-colors cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Загрузить новое фото</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleProductPhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="text"
                    value={editingProduct.image || ''}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, image: e.target.value })
                    }
                    placeholder="/assets/piknik/..."
                    className="w-full h-9 px-3 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                  />
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Название</label>
              <input
                type="text"
                required
                value={editingProduct.name || ''}
                onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">Категория</label>
                <select
                  value={editingProduct.categoryId || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, categoryId: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Подкатегория
                </label>
                <input
                  type="text"
                  value={editingProduct.subcategory || ''}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, subcategory: e.target.value })
                  }
                  placeholder="Напр. Свинина"
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  {editingProduct.variants && editingProduct.variants.length > 0
                    ? 'Мин. цена (авто)'
                    : 'Цена (₽)'}
                </label>
                <input
                  type="number"
                  min={0}
                  step="1"
                  required
                  disabled={Boolean(editingProduct.variants && editingProduct.variants.length > 0)}
                  value={
                    editingProduct.variants && editingProduct.variants.length > 0
                      ? Math.min(
                          ...editingProduct.variants.map((v) => Math.max(0, Number(v.price) || 0)),
                        )
                      : (editingProduct.price ?? 0)
                  }
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, price: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums disabled:opacity-55 focus:outline-none focus:border-[#FACC15]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">Ед. изм.</label>
                <select
                  value={editingProduct.unit || 'кг'}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, unit: e.target.value })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                >
                  <option value="кг">кг</option>
                  <option value="шт">шт</option>
                  <option value="уп">уп</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">Мин. заказ</label>
                <input
                  type="number"
                  min={0.1}
                  step={0.1}
                  value={editingProduct.minOrder ?? 0.5}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, minOrder: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            {/* Variants / size-based prices */}
            <div className="p-3.5 rounded-xl bg-[#0C0D0D] border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-white">
                  Варианты веса / калибра (напр. 2–3 кг, 3–6 кг)
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const existing = editingProduct.variants || [];
                    setEditingProduct({
                      ...editingProduct,
                      variants: [
                        ...existing,
                        {
                          id: `var_${Date.now()}_${existing.length}`,
                          label: existing.length === 0 ? '2–3 кг' : '',
                          price: Number(editingProduct.price) || 0,
                        },
                      ],
                    });
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-[11px] font-semibold hover:bg-[#EAB308] cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>Добавить вариант</span>
                </button>
              </div>

              {editingProduct.variants && editingProduct.variants.length > 0 ? (
                <div className="space-y-2">
                  {editingProduct.variants.map((variant, idx) => (
                    <div key={variant.id || idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={variant.label}
                        placeholder="Напр. 2–3 кг"
                        onChange={(e) => {
                          const updated = [...(editingProduct.variants || [])];
                          updated[idx] = { ...variant, label: e.target.value };
                          setEditingProduct({ ...editingProduct, variants: updated });
                        }}
                        className="flex-1 h-9 px-2.5 rounded-lg border border-white/15 bg-[#171918] text-xs text-white placeholder:text-white/35 focus:outline-none focus:border-[#FACC15]"
                      />
                      <input
                        type="number"
                        min={0}
                        step={1}
                        value={variant.price}
                        onChange={(e) => {
                          const updated = [...(editingProduct.variants || [])];
                          updated[idx] = { ...variant, price: Number(e.target.value) };
                          setEditingProduct({ ...editingProduct, variants: updated });
                        }}
                        className="w-24 h-9 px-2.5 rounded-lg border border-white/15 bg-[#171918] text-xs text-white text-right tabular-nums font-semibold focus:outline-none focus:border-[#FACC15]"
                      />
                      <span className="text-xs text-white/55">₽</span>
                      <button
                        type="button"
                        aria-label="Удалить вариант"
                        onClick={() => {
                          const updated = (editingProduct.variants || []).filter(
                            (_, i) => i !== idx,
                          );
                          setEditingProduct({
                            ...editingProduct,
                            variants: updated.length > 0 ? updated : undefined,
                          });
                        }}
                        className="p-1.5 rounded-lg text-white/60 hover:bg-red-500/15 hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-white/55">
                  Если у товара несколько цен в зависимости от размера (как у сёмги 2–3 кг и 3–6 кг), добавьте варианты здесь.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Описание</label>
              <textarea
                rows={3}
                value={editingProduct.description || ''}
                onChange={(e) =>
                  setEditingProduct({ ...editingProduct, description: e.target.value })
                }
                className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div className="flex flex-wrap gap-5 pt-1 text-xs font-medium text-white/85">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingProduct.inStock !== false}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, inStock: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FACC15]"
                />
                <span>Активен на витрине</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingProduct.isHit)}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, isHit: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FACC15]"
                />
                <span>Хит продаж</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(editingProduct.isNew)}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, isNew: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#FACC15]"
                />
                <span>Новинка</span>
              </label>
            </div>

            <div className="pt-3 border-t border-white/10 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingProduct(null)}
                className="px-4 h-10 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm font-medium text-white/75 hover:text-white cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Edit / Create Submodal */}
      {authenticated && editingCategory && (
        <div
          className="fixed inset-0 z-[65] flex items-center justify-center p-4 bg-black/75"
          onClick={() => setEditingCategory(null)}
        >
          <form
            onSubmit={handleSaveCategory}
            onClick={(e) => e.stopPropagation()}
            className="bg-[#171918] text-white border border-white/15 rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-semibold text-[#FACC15]">
                {isNewCategory ? 'Новая категория' : 'Редактировать категорию'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="p-1.5 rounded-lg text-white/65 hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <div className="w-20 h-20 rounded-xl overflow-hidden bg-[#0C0D0D] border border-white/10 shrink-0">
                <ResilientImage
                  src={editingCategory.image || ''}
                  alt={editingCategory.name || 'Фото'}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 space-y-2">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Загрузить обложку</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/gif"
                    onChange={handleCategoryPhotoUpload}
                    className="hidden"
                  />
                </label>
                <input
                  type="text"
                  value={editingCategory.image || ''}
                  onChange={(e) =>
                    setEditingCategory({ ...editingCategory, image: e.target.value })
                  }
                  className="w-full h-9 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">Название</label>
              <input
                type="text"
                required
                value={editingCategory.name || ''}
                onChange={(e) =>
                  setEditingCategory({ ...editingCategory, name: e.target.value })
                }
                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                Описание для слайдера
              </label>
              <textarea
                rows={2}
                value={editingCategory.subtitle || ''}
                onChange={(e) =>
                  setEditingCategory({ ...editingCategory, subtitle: e.target.value })
                }
                className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                Порядок показа (слайд)
              </label>
              <input
                type="number"
                min={1}
                value={editingCategory.order ?? 1}
                onChange={(e) =>
                  setEditingCategory({ ...editingCategory, order: Number(e.target.value) })
                }
                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div className="pt-3 border-t border-white/10 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingCategory(null)}
                className="px-4 h-10 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm font-medium text-white/75 hover:text-white cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Hero Slide Edit Modal */}
      {editingSlide && (
        <div className="fixed inset-0 z-[70] bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={handleSaveSlide}
            className="bg-[#171918] border border-white/15 rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4 text-white"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-display text-xl font-bold text-white">
                {isNewSlide ? 'Новый слайд на главной' : 'Редактировать слайд'}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSlide(null)}
                className="p-1.5 text-white/55 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4">
              <div className="w-28 h-28 rounded-xl overflow-hidden bg-[#0C0D0D] border border-white/10 shrink-0">
                <ResilientImage
                  src={resolveHeroSlideImage(editingSlide.image, editingSlide.title)}
                  alt="Превью слайда"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs font-medium text-white hover:border-[#FACC15] hover:text-[#FACC15] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Загрузить картинку</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleSlidePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  <select
                    value={
                      HERO_PRESET_IMAGES.some((p) => p.key === editingSlide.image)
                        ? editingSlide.image
                        : ''
                    }
                    onChange={(e) => {
                      if (e.target.value) {
                        setEditingSlide({ ...editingSlide, image: e.target.value });
                      }
                    }}
                    aria-label="Готовый фон слайда"
                    className="h-9 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:border-[#FACC15]"
                  >
                    <option value="">Выбрать готовый фон...</option>
                    {HERO_PRESET_IMAGES.map((preset) => (
                      <option key={preset.key} value={preset.key}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  value={editingSlide.image || ''}
                  onChange={(e) => setEditingSlide({ ...editingSlide, image: e.target.value })}
                  placeholder="Путь к фото, preset:... или https://..."
                  className="w-full h-9 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-xs text-white focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Оформление картинки
                </label>
                <select
                  value={editingSlide.imageLayout || 'backdrop'}
                  onChange={(e) =>
                    setEditingSlide({
                      ...editingSlide,
                      imageLayout: e.target.value as HeroSlideImageLayout,
                    })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                >
                  <option value="backdrop">Во весь фон слайда (фото)</option>
                  <option value="poster">Карточка справа без обрезки (афиша / баннер)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Порядок показа
                </label>
                <input
                  type="number"
                  min={1}
                  value={editingSlide.order ?? 1}
                  onChange={(e) =>
                    setEditingSlide({ ...editingSlide, order: Number(e.target.value) })
                  }
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white tabular-nums focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Верхняя подпись (рубрика)
                </label>
                <input
                  type="text"
                  value={editingSlide.eyebrow || ''}
                  onChange={(e) => setEditingSlide({ ...editingSlide, eyebrow: e.target.value })}
                  placeholder="Например: Кафе «Пикник» · Вакансия"
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Адрес / город (необязательно)
                </label>
                <input
                  type="text"
                  value={editingSlide.location || ''}
                  onChange={(e) => setEditingSlide({ ...editingSlide, location: e.target.value })}
                  placeholder="г. Кандалакша, ул. Советская, д. 5"
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                Заголовок слайда
              </label>
              <input
                type="text"
                required
                value={editingSlide.title || ''}
                onChange={(e) => setEditingSlide({ ...editingSlide, title: e.target.value })}
                placeholder="Например: Требуется сотрудник в кафе"
                className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-white/70 mb-1">
                Текст описания (переносы строк сохраняются)
              </label>
              <textarea
                rows={5}
                value={editingSlide.subtitle || ''}
                onChange={(e) => setEditingSlide({ ...editingSlide, subtitle: e.target.value })}
                placeholder="Подробности акции, вакансии или категории..."
                className="w-full p-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-white/70 mb-1">
                  Действие кнопки
                </label>
                <select
                  value={editingSlide.actionType || 'none'}
                  onChange={(e) => {
                    const nextType = e.target.value as HeroSlideActionType;
                    setEditingSlide({
                      ...editingSlide,
                      actionType: nextType,
                      actionValue:
                        nextType === 'category' && !categories.some((c) => c.id === editingSlide.actionValue)
                          ? categories[0]?.id || ''
                          : nextType === 'phone' && !editingSlide.actionValue
                            ? settings.phone || '+79110634785'
                            : editingSlide.actionValue || '',
                    });
                  }}
                  className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                >
                  <option value="category">Открыть категорию</option>
                  <option value="phone">Позвонить по телефону</option>
                  <option value="url">Перейти по ссылке</option>
                  <option value="none">Без кнопки</option>
                </select>
              </div>

              {editingSlide.actionType === 'category' && (
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">
                    Категория каталога
                  </label>
                  <select
                    value={editingSlide.actionValue || categories[0]?.id || ''}
                    onChange={(e) =>
                      setEditingSlide({ ...editingSlide, actionValue: e.target.value })
                    }
                    className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {(editingSlide.actionType === 'url' || editingSlide.actionType === 'phone') && (
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">
                    {editingSlide.actionType === 'phone' ? 'Номер телефона' : 'Ссылка (URL)'}
                  </label>
                  <input
                    type="text"
                    value={editingSlide.actionValue || ''}
                    onChange={(e) =>
                      setEditingSlide({ ...editingSlide, actionValue: e.target.value })
                    }
                    placeholder={
                      editingSlide.actionType === 'phone' ? '+79110634785' : 'https://edaknd.ru'
                    }
                    className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                  />
                </div>
              )}

              {editingSlide.actionType !== 'none' && (
                <div>
                  <label className="block text-xs font-medium text-white/70 mb-1">
                    Текст на кнопке
                  </label>
                  <input
                    type="text"
                    value={editingSlide.ctaLabel || ''}
                    onChange={(e) =>
                      setEditingSlide({ ...editingSlide, ctaLabel: e.target.value })
                    }
                    placeholder="Например: Позвонить"
                    className="w-full h-10 px-3 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm text-white focus:outline-none focus:border-[#FACC15]"
                  />
                </div>
              )}
            </div>

            <label className="flex items-center gap-2.5 text-sm text-white/85 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={editingSlide.enabled !== false}
                onChange={(e) => setEditingSlide({ ...editingSlide, enabled: e.target.checked })}
                className="w-4 h-4 accent-[#FACC15] cursor-pointer"
              />
              <span>Показывать этот слайд на главной странице</span>
            </label>

            <div className="pt-3 border-t border-white/10 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEditingSlide(null)}
                className="px-4 h-10 rounded-lg border border-white/15 bg-[#0C0D0D] text-sm font-medium text-white/75 hover:text-white cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 h-10 rounded-lg bg-[#FACC15] text-[#0C0D0D] text-sm font-semibold hover:bg-[#EAB308] disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Сохранение...' : 'Сохранить'}
              </button>
            </div>
          </form>
        </div>
      )}

      {authenticated && (
        <DetailedAnalyticsModal
          isOpen={isDetailedStatsOpen}
          onClose={() => setIsDetailedStatsOpen(false)}
          visitAnalytics={visitAnalytics}
          statsPreset={statsPreset}
          statsFrom={statsFrom}
          statsTo={statsTo}
          validOrderCount={orderStats.validCount}
          refreshing={refreshingOrders}
          onSelectPreset={applyStatsPreset}
          onChangeFrom={(val) => {
            setStatsPreset('custom');
            setStatsFrom(val);
          }}
          onChangeTo={(val) => {
            setStatsPreset('custom');
            setStatsTo(val);
          }}
          onRefresh={handleRefreshDetailedAnalytics}
        />
      )}
    </div>
  );
}
