import { create } from 'zustand';
import type { PreventaPaymentCondition, PreventaPriceTier } from 'api-client';
import { generateClientRequestId } from './preventaOfflineQueue.store';

export interface PreventaDraftItem {
  key: string; // `${productId}::${presentationId || 'BASE'}`
  existingItemId?: string;
  productId: string;
  presentationId: string | null;
  productName: string;
  unitName: string;
  unitsPerPresentation: number;
  quantity: number;
  unitPrice: number;
  catalogUnitPrice: number;
  priceTierApplied: PreventaPriceTier | string;
  trackStock: boolean;
  availableBase: number | null;
}

export interface PreventaOrderDraft {
  customerId: string;
  customerName: string;
  editingOrderId: string | null;
  editingOrderNumber: string | null;
  queuedOrderId?: string | null;
  clientRequestId: string;
  items: PreventaDraftItem[];
  deliveryDate: string;
  paymentCondition: PreventaPaymentCondition;
  notes: string;
  updatedAt: string;
}

const DRAFT_STORAGE_PREFIX = 'trackdeli_preventa_order_drafts_v1';

function getScopeKey(businessId: string, userId: string): string {
  return `${DRAFT_STORAGE_PREFIX}:${businessId}:${userId}`;
}

function readScopeDrafts(
  businessId: string,
  userId: string,
): Record<string, PreventaOrderDraft> {
  if (!businessId || !userId || typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(getScopeKey(businessId, userId));
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeScopeDrafts(
  businessId: string,
  userId: string,
  drafts: Record<string, PreventaOrderDraft>,
): void {
  if (!businessId || !userId || typeof window === 'undefined') return;
  try {
    localStorage.setItem(getScopeKey(businessId, userId), JSON.stringify(drafts));
  } catch {
    // Ignorar errores de cuota
  }
}

export function makeDraftLineKey(productId: string, presentationId: string | null): string {
  return `${productId}::${presentationId || 'BASE'}`;
}

export function getSavedDraftForCustomer(
  businessId: string,
  userId: string,
  customerId: string,
): PreventaOrderDraft | null {
  if (!businessId || !userId || !customerId) return null;
  const all = readScopeDrafts(businessId, userId);
  const draft = all[customerId];
  if (!draft || !Array.isArray(draft.items) || draft.items.length === 0) return null;
  return draft;
}

interface PreventaOrderDraftStoreState {
  scopeBusinessId: string;
  scopeUserId: string;
  activeDraft: PreventaOrderDraft | null;

  initScope: (businessId: string, userId: string) => void;
  startFreshDraft: (params: {
    businessId: string;
    userId: string;
    customerId: string;
    customerName: string;
    deliveryDate: string;
    paymentCondition?: PreventaPaymentCondition;
    editingOrderId?: string | null;
    editingOrderNumber?: string | null;
    queuedOrderId?: string | null;
    clientRequestId?: string;
    items?: PreventaDraftItem[];
    notes?: string;
    persistNow?: boolean;
  }) => PreventaOrderDraft;
  loadSavedDraft: (businessId: string, userId: string, customerId: string) => PreventaOrderDraft | null;
  discardDraft: (businessId: string, userId: string, customerId: string) => void;
  clearActiveDraft: () => void;

  addOrIncrementItem: (item: Omit<PreventaDraftItem, 'key'>) => void;
  setItemQuantity: (key: string, quantity: number) => void;
  setItemUnitPrice: (key: string, unitPrice: number) => void;
  removeItem: (key: string) => void;
  reconcileActiveDraftItems: (nextItems: PreventaDraftItem[], persist?: boolean) => void;
  setDeliveryDate: (deliveryDate: string) => void;
  setPaymentCondition: (paymentCondition: PreventaPaymentCondition) => void;
  setNotes: (notes: string) => void;
}

function persistDraftIfScoped(
  businessId: string,
  userId: string,
  draft: PreventaOrderDraft | null,
) {
  if (!businessId || !userId || !draft) return;
  if (draft.editingOrderId || draft.queuedOrderId) return;
  const all = readScopeDrafts(businessId, userId);
  if (draft.items.length === 0) {
    delete all[draft.customerId];
  } else {
    all[draft.customerId] = draft;
  }
  writeScopeDrafts(businessId, userId, all);
}

export const usePreventaOrderDraftStore = create<PreventaOrderDraftStoreState>((set, get) => ({
  scopeBusinessId: '',
  scopeUserId: '',
  activeDraft: null,

  initScope: (businessId, userId) => {
    set({ scopeBusinessId: businessId, scopeUserId: userId });
  },

  startFreshDraft: ({
    businessId,
    userId,
    customerId,
    customerName,
    deliveryDate,
    paymentCondition = 'CONTADO',
    editingOrderId = null,
    editingOrderNumber = null,
    queuedOrderId = null,
    clientRequestId,
    items = [],
    notes = '',
    persistNow = false,
  }) => {
    const draft: PreventaOrderDraft = {
      customerId,
      customerName,
      editingOrderId,
      editingOrderNumber,
      queuedOrderId,
      clientRequestId: clientRequestId || generateClientRequestId(),
      items,
      deliveryDate,
      paymentCondition,
      notes,
      updatedAt: new Date().toISOString(),
    };
    set({ scopeBusinessId: businessId, scopeUserId: userId, activeDraft: draft });
    if (persistNow) {
      persistDraftIfScoped(businessId, userId, draft);
    }
    return draft;
  },

  loadSavedDraft: (businessId, userId, customerId) => {
    const saved = getSavedDraftForCustomer(businessId, userId, customerId);
    if (!saved) return null;
    set({ scopeBusinessId: businessId, scopeUserId: userId, activeDraft: saved });
    return saved;
  },

  discardDraft: (businessId, userId, customerId) => {
    const all = readScopeDrafts(businessId, userId);
    delete all[customerId];
    writeScopeDrafts(businessId, userId, all);
    const current = get().activeDraft;
    if (current && current.customerId === customerId) {
      set({ activeDraft: null });
    }
  },

  clearActiveDraft: () => {
    set({ activeDraft: null });
  },

  addOrIncrementItem: (incoming) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const key = makeDraftLineKey(incoming.productId, incoming.presentationId);
    const existingIdx = activeDraft.items.findIndex((it) => it.key === key);
    let nextItems: PreventaDraftItem[];
    if (existingIdx >= 0) {
      nextItems = activeDraft.items.map((it, idx) =>
        idx === existingIdx
          ? {
              ...it,
              quantity: Math.round((it.quantity + incoming.quantity) * 1000) / 1000,
              availableBase: incoming.availableBase,
              trackStock: incoming.trackStock,
            }
          : it,
      );
    } else {
      nextItems = [...activeDraft.items, { ...incoming, key }];
    }
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  setItemQuantity: (key, quantity) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const rounded = Math.round(quantity * 1000) / 1000;
    const nextItems =
      rounded <= 0
        ? activeDraft.items.filter((it) => it.key !== key)
        : activeDraft.items.map((it) => (it.key === key ? { ...it, quantity: rounded } : it));
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  setItemUnitPrice: (key, unitPrice) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const safePrice = Math.max(0, Math.round(unitPrice * 100) / 100);
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      items: activeDraft.items.map((it) =>
        it.key === key ? { ...it, unitPrice: safePrice } : it,
      ),
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  removeItem: (key) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      items: activeDraft.items.filter((it) => it.key !== key),
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  reconcileActiveDraftItems: (nextItems, persist = true) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      items: nextItems,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    if (persist) {
      persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
    }
  },

  setDeliveryDate: (deliveryDate) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      deliveryDate,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  setPaymentCondition: (paymentCondition) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      paymentCondition,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },

  setNotes: (notes) => {
    const { activeDraft, scopeBusinessId, scopeUserId } = get();
    if (!activeDraft) return;
    const nextDraft: PreventaOrderDraft = {
      ...activeDraft,
      notes,
      updatedAt: new Date().toISOString(),
    };
    set({ activeDraft: nextDraft });
    persistDraftIfScoped(scopeBusinessId, scopeUserId, nextDraft);
  },
}));
