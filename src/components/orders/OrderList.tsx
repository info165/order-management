import React, { useState, useMemo, useRef, useCallback } from 'react';
import {
  Search,
  Filter,
  Plus,
  Trash2,
  RotateCcw,
  CheckSquare,
  Square,
  AlertCircle,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Columns,
  UserCheck,
  Check,
  CheckCheck,
  Tag,
  StickyNote,
  Download
} from 'lucide-react';
import { Order, OrderStatus, PaymentStatus, DispatchStatus, UserProfile, Agent, School } from '../../types';
import { CurrencyFormatter } from '../common/CurrencyFormatter';
import { StatusBadge } from '../common/StatusBadge';
import { TrackingLink } from '../common/TrackingLink';
import { WhatsAppButton } from '../common/WhatsAppButton';
import { EmailButton } from '../common/EmailButton';
import { OrderNotesModal } from './OrderNotesModal';
import { getDisplaySerialNo } from '../../utils/orderDisplay';
import { toDateInputValue } from '../../utils/dateInput';
import { exportOrdersToExcel, exportFilteredOrdersToExcel } from '../../services/importExportService';
import { getAgents, bulkUpdateOrderAgent, subscribeToRealtimeCommissionPayments, isCommissionPaymentPaid, subscribeToRealtimeSchools, softDeleteOrder, getOrderIdsWithTds } from '../../services/dataService';
import { ColumnFilterPopover, NumericFilterValue } from './ColumnFilterPopover';
import { CheckboxFilterDropdown } from './CheckboxFilterDropdown';
import { SchoolCommissionPanel } from '../admin/SchoolCommissionPanel';
import type { CommissionPayment } from '../../types';
import {
  agentOptionsFrom,
  categoryOptionsFrom,
  companyOptionsFrom,
  keepSelectedVisible,
  schoolOptionsFrom,
  stateOptionsFrom,
  normalizeStateKey
} from '../../utils/orderFilterOptions';
import { orderPassesFilters, type FilterColumn, type OrderFilterState } from '../../utils/orderFiltering';
import { useColumnResize } from './useColumnResize';
import { OrderProcurementBadge } from '../inventory/OrderProcurementBadge';
import { CombinedPaymentModal } from './CombinedPaymentModal';

// At-a-glance document status for the Dispatch & Courier column: a single
// tick for the Consignment Note (CN) upload, a double tick (WhatsApp-style
// "delivered/read" mark) for the Proof of Delivery (POD) upload - so the
// two checkboxes on the Dispatch & Logistics tab never need to be opened
// just to confirm they're both in.
const DispatchDocStatus: React.FC<{ cnUploaded: boolean; podUploaded: boolean }> = ({ cnUploaded, podUploaded }) => (
  <div className="inline-flex items-center gap-[3px] shrink-0">
    <span
      title={cnUploaded ? 'Consignment Note (CN) uploaded' : 'Consignment Note (CN) not uploaded yet'}
      className={`flex items-center justify-center w-4 h-4 rounded-full transition-colors duration-200 ${
        cnUploaded
          ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200'
          : 'bg-slate-50 text-slate-300 ring-1 ring-slate-200'
      }`}
    >
      <Check className="w-2.5 h-2.5" strokeWidth={3} />
    </span>
    <span
      title={podUploaded ? 'Proof of Delivery (POD) uploaded' : 'Proof of Delivery (POD) not uploaded yet'}
      className={`flex items-center justify-center w-4 h-4 rounded-full transition-colors duration-200 ${
        podUploaded
          ? 'bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200'
          : 'bg-slate-50 text-slate-300 ring-1 ring-slate-200'
      }`}
    >
      <CheckCheck className="w-2.5 h-2.5" strokeWidth={3} />
    </span>
  </div>
);

interface OrderListProps {
  orders: Order[];
  currentUser: UserProfile;
  onSelectOrder: (order: Order) => void;
  onOpenNewOrder: () => void;
  onOpenImport: () => void;
  onDeleteOrder: (orderId: string) => void;
  onBatchStatusUpdate: (orderIds: string[], newStatus: OrderStatus) => void;
  onOrdersUpdated?: () => void;
  initialFilterCategory?: string;
  // Lets a specific screen (e.g. the CB page's per-school view) add one more
  // button to the existing bulk-selection bar, without every other OrderList
  // usage in the app needing to know about it - omitted, nothing changes.
  extraBulkAction?: { label: string; onClick: (selectedOrderIds: string[]) => void };
  // The "CB" commission-paid badge is only relevant on the hidden /cb page's
  // order list, not the main Orders/Dispatches/Payments/Followups views -
  // opt-in only, so it stays invisible (and doesn't even subscribe to
  // commissionPayments) everywhere else.
  showCommissionPaidBadge?: boolean;
  // The per-school "commission paid" panel above the table. Separate from the
  // badge switch because the main Orders Registry turns the badge on for the
  // Super Admin too - the panel belongs on the /cb page only.
  showCommissionPanel?: boolean;
  // getDisplaySerialNo() needs the FULL, unfiltered order list to compute a
  // real SL. NO. - every other OrderList caller already passes that as
  // `orders` itself, but the CB page pre-filters `orders` down to just one
  // school before handing it to this component, which made SL. NO. show
  // 1, 2, 3... (that school's own position) instead of each order's true
  // registry-wide position. Optional: defaults to `orders`, so every
  // existing caller is unaffected.
  allOrders?: Order[];
  // The CB page's Add Payments screen wants the table empty until the user
  // has actually searched or picked a school - showing every order by
  // default (like the main Orders tab does) isn't what that screen is for.
  // Opt-in only: every other OrderList usage keeps showing everything by
  // default, unaffected.
  requireSchoolSelection?: boolean;
  // Pins the checkbox column to the left edge while scrolling horizontally,
  // so it can't drift out of alignment with the row you're trying to select
  // once other columns are wider than the viewport. Opt-in only - the CB
  // page's wide order list is the only place this was actually confusing.
  freezeCheckboxColumn?: boolean;
}

export const OrderList: React.FC<OrderListProps> = ({
  orders,
  currentUser,
  onSelectOrder,
  onOpenNewOrder,
  onOpenImport,
  onBatchStatusUpdate,
  onOrdersUpdated,
  initialFilterCategory,
  extraBulkAction,
  showCommissionPaidBadge,
  showCommissionPanel,
  allOrders,
  requireSchoolSelection,
  freezeCheckboxColumn
}) => {
  const isAgent = currentUser.role === 'AGENT';
  const isAdmin = currentUser.role === 'SUPER_ADMIN' || currentUser.role === 'ADMIN';

  // Column Resizing Hook
  const { widths, resizingCol, startResize } = useColumnResize();

  // Active open popover tracking
  const [openPopoverId, setOpenPopoverId] = useState<string | null>(null);

  // Global search & quick filters
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOverdueDelivery, setFilterOverdueDelivery] = useState(false);
  const [filterOverduePayment, setFilterOverduePayment] = useState(false);
  // Active Orders (delivered, payment strictly pending) / Completed Orders
  // (delivered and fully paid) - mutually exclusive quick toggles.
  const [filterActiveOrders, setFilterActiveOrders] = useState(false);
  const [filterCompletedOrders, setFilterCompletedOrders] = useState(false);
  // Defaults to the current financial year, not "All", so opening the
  // registry lands you on this year's orders rather than every year mixed
  // together. "All FY" is still one click away in the dropdown.
  const [selectedFY, setSelectedFY] = useState('2026-27');

  // Excel / Google Sheets Column Filters state
  const [colContractSearch, setColContractSearch] = useState('');
  const [colSelectedSchools, setColSelectedSchools] = useState<string[]>([]);
  const [colSelectedStates, setColSelectedStates] = useState<string[]>([]);
  const [colSelectedCategories, setColSelectedCategories] = useState<string[]>([]);
  const [colSelectedAgents, setColSelectedAgents] = useState<string[]>([]);
  const [colValueFilter, setColValueFilter] = useState<NumericFilterValue>({ mode: 'ANY' });
  const [colSelectedCompanies, setColSelectedCompanies] = useState<string[]>([]);
  const [colSelectedStatuses, setColSelectedStatuses] = useState<string[]>([]);
  const [colSelectedDispatchStatuses, setColSelectedDispatchStatuses] = useState<string[]>([]);
  const [colSelectedPaymentStatuses, setColSelectedPaymentStatuses] = useState<string[]>([]);

  // Sorting state - default to SL. NO. ascending (1, 2, 3...)
  const [sortConfig, setSortConfig] = useState<{
    key: string;
    direction: 'asc' | 'desc';
  } | null>({ key: 'serialNumber', direction: 'asc' });

  // Row selection state
  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [batchModalOpen, setBatchModalOpen] = useState(false);

  // Bulk delete (admins only): select orders, press Delete, confirm.
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [batchTargetStatus, setBatchTargetStatus] = useState<OrderStatus>('READY_FOR_DISPATCH');
  // Combined payment (admins only): one payment covering 2+ selected orders.
  const [showCombinedPayment, setShowCombinedPayment] = useState(false);
  // Notes button in the Action column - which order's notes panel is open, if any.
  const [notesOrder, setNotesOrder] = useState<Order | null>(null);

  const canManageOrders = !isAgent && (isAdmin || currentUser.role === 'DATA_ENTRY_OPERATOR' || currentUser.role === 'ACCOUNTS' || currentUser.role === 'DISPATCH');
  // Matches the database's actual create permission (firestore.rules' isAdminOrOps()):
  // only Admin/Super Admin/Data Entry can create orders. Accounts and Dispatch can view
  // and update specific fields on existing orders, but not create new ones - showing
  // them a "New Order"/"Upload Excel" button that always fails silently in the
  // background would be misleading.
  const canCreateOrders = isAdmin || currentUser.role === 'DATA_ENTRY_OPERATOR';

  // Bulk Agent Reassignment state
  const [agentsList, setAgentsList] = useState<Agent[]>([]);
  const [bulkSelectedAgentId, setBulkSelectedAgentId] = useState('');
  const [isApplyingBulkAgent, setIsApplyingBulkAgent] = useState(false);
  const [bulkAgentMessage, setBulkAgentMessage] = useState<string | null>(null);

  React.useEffect(() => {
    getAgents().then(setAgentsList).catch(console.error);
  }, []);

  // School Registry phone numbers, for the WhatsApp button (admins only, so
  // other roles don't pay for the extra read). Read-only.
  const [schoolsById, setSchoolsById] = useState<Map<string, School>>(new Map());
  React.useEffect(() => {
    if (!isAdmin) return;
    return subscribeToRealtimeSchools((list) => setSchoolsById(new Map(list.map(s => [s.schoolId, s]))));
  }, [isAdmin]);

  // Which orders have a recorded commission payment (from the hidden /cb
  // page's "Mark as Paid") - only relevant, and only subscribed to, when
  // this instance opted into showCommissionPaidBadge. A single
  // commissionPayments record can cover more than one order at once, hence
  // flattening every record's orderIds into one lookup set rather than
  // assuming a 1:1 relationship.
  const [commissionPaidOrderIds, setCommissionPaidOrderIds] = useState<Set<string>>(new Set());
  // The same records in full, for the per-school "commission paid" panel.
  const [commissionPayments, setCommissionPayments] = useState<CommissionPayment[]>([]);
  React.useEffect(() => {
    if (!showCommissionPaidBadge) return;
    const unsubscribe = subscribeToRealtimeCommissionPayments((payments) => {
      const ids = new Set<string>();
      // A DRAFT hasn't actually been paid yet - only a real completed
      // payment should mark an order with the "CB" badge.
      payments.filter(isCommissionPaymentPaid).forEach(p => p.orderIds.forEach(oid => ids.add(oid)));
      setCommissionPaidOrderIds(ids);
      setCommissionPayments(payments);
    });
    return unsubscribe;
  }, [showCommissionPaidBadge]);

  // Which orders have a payment with TDS deducted - unlocks the TDS email in
  // each row's Email menu. Admin-only (the only role that sees that button).
  // Re-read whenever any order is updated, since recording a payment updates
  // its order; a failed read keeps the previous answer.
  const [tdsOrderIds, setTdsOrderIds] = useState<Set<string>>(new Set());
  const latestOrderUpdate = useMemo(
    () => orders.reduce((latest, o) => (o.updatedAt && o.updatedAt > latest ? o.updatedAt : latest), ''),
    [orders]
  );
  React.useEffect(() => {
    if (!isAdmin) return;
    let cancelled = false;
    getOrderIdsWithTds()
      .then(ids => { if (!cancelled) setTdsOrderIds(ids); })
      .catch(err => console.warn('Could not load TDS payments for the email menu:', err));
    return () => { cancelled = true; };
  }, [isAdmin, latestOrderUpdate]);

  const handleApplyBulkAgent = async () => {
    if (!bulkSelectedAgentId || selectedOrderIds.length === 0) return;
    setIsApplyingBulkAgent(true);
    setBulkAgentMessage(null);
    try {
      // Respects selection strictly: applies ONLY to the selected order IDs
      await bulkUpdateOrderAgent(selectedOrderIds, bulkSelectedAgentId, currentUser);

      // Notify parent to refresh data immediately without requiring a manual page refresh
      if (onOrdersUpdated) {
        onOrdersUpdated();
      }

      const count = selectedOrderIds.length;
      setSelectedOrderIds([]);
      setBulkSelectedAgentId('');
      setBulkAgentMessage(`Assigned ${count} order(s) to agent!`);
      setTimeout(() => setBulkAgentMessage(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Failed to bulk reassign agent.');
    } finally {
      setIsApplyingBulkAgent(false);
    }
  };

  const todayStr = new Date().toISOString().split('T')[0];

  // Options lists for multi-select popovers - a filter inside a filter. Each
  // list is built from the orders that pass EVERY other active filter (search
  // box, financial year, overdue buttons, and the ticks in the other columns),
  // leaving out only its own column's ticks so a second value can still be
  // ticked. Counts are within that set too. A value that is already ticked but
  // has no matching orders stays listed (count 0) so it can be unticked.
  const filterState = useMemo<OrderFilterState>(() => ({
    searchQuery,
    selectedFY,
    overdueDelivery: filterOverdueDelivery,
    overduePayment: filterOverduePayment,
    activeOrders: filterActiveOrders,
    completedOrders: filterCompletedOrders,
    todayStr,
    contractSearch: colContractSearch,
    schools: colSelectedSchools,
    states: colSelectedStates,
    categories: colSelectedCategories,
    agents: colSelectedAgents,
    companies: colSelectedCompanies,
    statuses: colSelectedStatuses,
    dispatchStatuses: colSelectedDispatchStatuses,
    paymentStatuses: colSelectedPaymentStatuses,
    valueFilter: colValueFilter,
    isAgentView: isAgent
  }), [
    searchQuery, selectedFY, filterOverdueDelivery, filterOverduePayment, filterActiveOrders, filterCompletedOrders,
    todayStr, colContractSearch,
    colSelectedSchools, colSelectedStates, colSelectedCategories, colSelectedAgents, colSelectedCompanies,
    colSelectedStatuses, colSelectedDispatchStatuses, colSelectedPaymentStatuses, colValueFilter, isAgent
  ]);
  const scopeFor = (column: FilterColumn) => orders.filter(o => orderPassesFilters(o, filterState, column));
  const schoolScope = useMemo(() => scopeFor('school'), [orders, filterState]);
  const stateScope = useMemo(() => scopeFor('state'), [orders, filterState]);
  const categoryScope = useMemo(() => scopeFor('category'), [orders, filterState]);
  const agentScope = useMemo(() => scopeFor('agent'), [orders, filterState]);
  const companyScope = useMemo(() => scopeFor('company'), [orders, filterState]);
  const statusScope = useMemo(() => scopeFor('status'), [orders, filterState]);
  const dispatchScope = useMemo(() => scopeFor('dispatch'), [orders, filterState]);
  const paymentScope = useMemo(() => scopeFor('payment'), [orders, filterState]);
  const partnerNames = useMemo(() => new Map(agentOptionsFrom(orders).map(o => [o.value, o.label])), [orders]);

  const schoolOptions = useMemo(
    () => keepSelectedVisible(schoolOptionsFrom(schoolScope), colSelectedSchools),
    [schoolScope, colSelectedSchools]
  );

  const stateOptions = useMemo(
    () => keepSelectedVisible(stateOptionsFrom(stateScope), colSelectedStates),
    [stateScope, colSelectedStates]
  );

  const categoryOptions = useMemo(
    () => keepSelectedVisible(categoryOptionsFrom(categoryScope), colSelectedCategories),
    [categoryScope, colSelectedCategories]
  );

  const agentOptions = useMemo(
    () => keepSelectedVisible(agentOptionsFrom(agentScope), colSelectedAgents, id => partnerNames.get(id) || id),
    [agentScope, colSelectedAgents, partnerNames]
  );

  const companyOptions = useMemo(
    () => keepSelectedVisible(companyOptionsFrom(companyScope), colSelectedCompanies),
    [companyScope, colSelectedCompanies]
  );

  const statusOptions = useMemo(() => {
    const counts = new Map<string, number>();
    statusScope.forEach(o => {
      counts.set(o.status, (counts.get(o.status) || 0) + 1);
    });
    return [
      { value: 'PO_RECEIVED', label: 'PO Received' },
      { value: 'PROCESSING', label: 'Processing' },
      { value: 'READY_FOR_DISPATCH', label: 'Ready for Dispatch' },
      { value: 'PARTIALLY_DISPATCHED', label: 'Partial Dispatch' },
      { value: 'DISPATCHED', label: 'Dispatched' },
      { value: 'DELIVERED', label: 'Delivered' },
      { value: 'CLOSED', label: 'Closed' },
      { value: 'CANCELLED', label: 'Cancelled' }
    ].map(opt => ({ ...opt, count: counts.get(opt.value) || 0 }));
  }, [statusScope]);

  const dispatchOptions = useMemo(() => {
    const counts = new Map<string, number>();
    dispatchScope.forEach(o => {
      counts.set(o.dispatchStatus, (counts.get(o.dispatchStatus) || 0) + 1);
    });
    return [
      { value: 'NOT_READY', label: 'Not Ready' },
      { value: 'PACKED', label: 'Packed' },
      { value: 'PARTIALLY_DISPATCHED', label: 'Partially Dispatched' },
      { value: 'DISPATCHED', label: 'Dispatched' },
      { value: 'DELIVERED', label: 'Delivered' }
    ].map(opt => ({ ...opt, count: counts.get(opt.value) || 0 }));
  }, [dispatchScope]);

  const paymentOptions = useMemo(() => {
    const counts = new Map<string, number>();
    paymentScope.forEach(o => {
      counts.set(o.paymentStatus, (counts.get(o.paymentStatus) || 0) + 1);
    });
    return [
      { value: 'PAID', label: 'Paid in Full' },
      { value: 'PARTIALLY_PAID', label: 'Partially Paid' },
      { value: 'PAYMENT_PENDING', label: 'Payment Pending' },
      { value: 'INVOICE_GENERATED', label: 'Invoice Generated' }
    ].map(opt => ({ ...opt, count: counts.get(opt.value) || 0 }));
  }, [paymentScope]);

  // Handle Sort Toggles - Always defaults to SL. NO. ascending
  const handleSort = (columnKey: string) => {
    setSortConfig(prev => {
      if (!prev || prev.key !== columnKey) {
        return { key: columnKey, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { key: columnKey, direction: 'desc' };
      }
      // Return to default SL. NO. ascending order
      return { key: 'serialNumber', direction: 'asc' };
    });
  };

  // Filter Active States for Badges
  const isContractFiltered = colContractSearch.trim().length > 0;
  const isSchoolFiltered = colSelectedSchools.length > 0;
  const isStateFiltered = colSelectedStates.length > 0;
  const isCategoryFiltered = colSelectedCategories.length > 0;
  const isAgentFiltered = colSelectedAgents.length > 0;
  const isValueFiltered = colValueFilter.mode !== 'ANY';
  const isCompanyFiltered = colSelectedCompanies.length > 0;
  const isStatusFiltered = colSelectedStatuses.length > 0;
  const isDispatchFiltered = colSelectedDispatchStatuses.length > 0;
  const isPaymentFiltered = colSelectedPaymentStatuses.length > 0;

  const hasAnyFilterActive =
    searchQuery.trim() !== '' ||
    filterOverdueDelivery ||
    filterOverduePayment ||
    filterActiveOrders ||
    filterCompletedOrders ||
    selectedFY !== 'ALL' ||
    isContractFiltered ||
    isSchoolFiltered ||
    isStateFiltered ||
    isCategoryFiltered ||
    isAgentFiltered ||
    isValueFiltered ||
    isCompanyFiltered ||
    isStatusFiltered ||
    isDispatchFiltered ||
    isPaymentFiltered;

  // How many distinct filters are active right now - drives the
  // auto-appearing "Download Excel" button below (read-only; just counts
  // existing filter flags, touches nothing in the database).
  const activeFilterCount = [
    searchQuery.trim() !== '',
    selectedFY !== 'ALL',
    filterOverdueDelivery,
    filterOverduePayment,
    filterActiveOrders,
    filterCompletedOrders,
    isContractFiltered,
    isSchoolFiltered,
    isStateFiltered,
    isCategoryFiltered,
    isAgentFiltered,
    isValueFiltered,
    isCompanyFiltered,
    isStatusFiltered,
    isDispatchFiltered,
    isPaymentFiltered
  ].filter(Boolean).length;

  // Clear all filters
  const handleResetAllFilters = () => {
    setSearchQuery('');
    setFilterOverdueDelivery(false);
    setFilterOverduePayment(false);
    setFilterActiveOrders(false);
    setFilterCompletedOrders(false);
    setSelectedFY('ALL');
    setColContractSearch('');
    setColSelectedSchools([]);
    setColSelectedStates([]);
    setColSelectedCategories([]);
    setColSelectedAgents([]);
    setColValueFilter({ mode: 'ANY' });
    setColSelectedCompanies([]);
    setColSelectedStatuses([]);
    setColSelectedDispatchStatuses([]);
    setColSelectedPaymentStatuses([]);
    setSortConfig({ key: 'serialNumber', direction: 'asc' });
  };

  // Core Filtering Pipeline
  const filteredOrders = useMemo(() => {
    // Nothing searched/selected yet on a requireSchoolSelection screen -
    // show nothing rather than every order in the system.
    if (requireSchoolSelection && !searchQuery.trim() && !isSchoolFiltered) {
      return [];
    }
    return orders.filter(o => {
      if (o.isDeleted) return false;

      // Global text search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const contractStr = (o.contractNumber || o.purchaseOrderNumber || o.orderNumber || '').toLowerCase();
        const match =
          (o.serialNumber !== undefined && String(o.serialNumber).includes(q)) ||
          contractStr.includes(q) ||
          o.orderId.toLowerCase().includes(q) ||
          o.schoolName.toLowerCase().includes(q) ||
          (o.company && o.company.toLowerCase().includes(q)) ||
          (o.agentName && o.agentName.toLowerCase().includes(q)) ||
          (o.category && o.category.toLowerCase().includes(q)) ||
          (o.docketNumber && o.docketNumber.toLowerCase().includes(q)) ||
          (o.courierName && o.courierName.toLowerCase().includes(q));
        if (!match) return false;
      }

      // Financial year
      if (selectedFY !== 'ALL' && o.financialYear !== selectedFY) return false;

      // Overdue delivery
      if (filterOverdueDelivery) {
        const isOverdue =
          o.expectedDeliveryDate &&
          o.expectedDeliveryDate < todayStr &&
          o.deliveryStatus !== 'Delivered' &&
          o.status !== 'DELIVERED' &&
          o.status !== 'CANCELLED';
        if (!isOverdue) return false;
      }

      // Overdue payment
      if (filterOverduePayment) {
        const isOverdue =
          o.expectedPaymentDate &&
          o.expectedPaymentDate < todayStr &&
          o.paymentStatus !== 'PAID' &&
          o.status !== 'CANCELLED';
        if (!isOverdue) return false;
      }

      // Active Orders: delivered, payment strictly pending
      if (filterActiveOrders && !(o.status === 'DELIVERED' && o.paymentStatus === 'PAYMENT_PENDING')) {
        return false;
      }

      // Completed Orders: delivered and fully paid
      if (filterCompletedOrders && !(o.status === 'DELIVERED' && o.paymentStatus === 'PAID')) {
        return false;
      }

      // Column: Contract text search
      if (isContractFiltered) {
        const term = colContractSearch.toLowerCase().trim();
        const contractStr = (o.contractNumber || o.purchaseOrderNumber || o.orderNumber || '').toLowerCase();
        const serialStr = o.serialNumber !== undefined ? String(o.serialNumber) : '';
        if (!contractStr.includes(term) && !serialStr.includes(term)) {
          return false;
        }
      }

      // Column: Schools multi-select
      if (isSchoolFiltered && !colSelectedSchools.includes(o.schoolName)) {
        return false;
      }

      // Column: State multi-select - compared after the same case/spacing
      // normalization the State dropdown's own options are built from, so
      // "Assam"/"ASSAM"/"assam" are treated as the one state they are.
      if (isStateFiltered && !colSelectedStates.includes(o.state ? normalizeStateKey(o.state) : '')) {
        return false;
      }

      // Column: Categories multi-select
      if (isCategoryFiltered && !colSelectedCategories.includes(o.category)) {
        return false;
      }

      // Column: Agents multi-select
      if (!isAgent && isAgentFiltered && !colSelectedAgents.includes(o.agentId || 'AGT-DIRECT')) {
        return false;
      }

      // Column: Companies multi-select
      if (isCompanyFiltered && !colSelectedCompanies.includes(o.company || 'FIPL')) {
        return false;
      }

      // Column: Order Statuses multi-select
      if (isStatusFiltered && !colSelectedStatuses.includes(o.status)) {
        return false;
      }

      // Column: Dispatch Statuses multi-select
      if (isDispatchFiltered && !colSelectedDispatchStatuses.includes(o.dispatchStatus)) {
        return false;
      }

      // Column: Payment Statuses multi-select. Cancelled orders are excluded
      // here regardless of which payment status they still carry (e.g. a
      // cancelled order that was never paid keeps paymentStatus
      // PAYMENT_PENDING) - nothing is actually owed on a cancelled order, so
      // it shouldn't surface under a payment-status filter.
      if (isPaymentFiltered && (o.status === 'CANCELLED' || !colSelectedPaymentStatuses.includes(o.paymentStatus))) {
        return false;
      }

      // Column: Value numeric filter
      if (colValueFilter.mode !== 'ANY') {
        const val = o.orderValue;
        const min = colValueFilter.min ?? 0;
        const max = colValueFilter.max ?? Infinity;

        if (colValueFilter.mode === 'GT' && val < min) return false;
        if (colValueFilter.mode === 'LT' && val > max) return false;
        if (colValueFilter.mode === 'BETWEEN' && (val < min || val > max)) return false;
        if (colValueFilter.mode === 'EQ' && val !== min) return false;
      }

      return true;
    });
  }, [
    orders,
    requireSchoolSelection,
    searchQuery,
    selectedFY,
    filterOverdueDelivery,
    filterOverduePayment,
    filterActiveOrders,
    filterCompletedOrders,
    todayStr,
    isContractFiltered,
    colContractSearch,
    isSchoolFiltered,
    colSelectedSchools,
    isStateFiltered,
    colSelectedStates,
    isCategoryFiltered,
    colSelectedCategories,
    isAgentFiltered,
    colSelectedAgents,
    isCompanyFiltered,
    colSelectedCompanies,
    isStatusFiltered,
    colSelectedStatuses,
    isDispatchFiltered,
    colSelectedDispatchStatuses,
    isPaymentFiltered,
    colSelectedPaymentStatuses,
    colValueFilter,
    isAgent
  ]);

  // The "of N" denominator for the orders-count badge: the total for whichever
  // financial year is selected (so a year reads "48 of 48", not "48 of 246"
  // against every year combined), or the grand total when no year is picked.
  const fyScopedTotal = useMemo(
    () => (selectedFY === 'ALL' ? orders.length : orders.filter(o => o.financialYear === selectedFY).length),
    [orders, selectedFY]
  );

  // Core Sorting Pipeline - Defaults strictly to SL. NO. ascending (1, 2, 3...)
  const sortedOrders = useMemo(() => {
    if (!sortConfig) {
      return [...filteredOrders].sort((a, b) => (a.serialNumber || 0) - (b.serialNumber || 0));
    }

    const { key, direction } = sortConfig;
    const factor = direction === 'asc' ? 1 : -1;

    return [...filteredOrders].sort((a, b) => {
      let valA: any = '';
      let valB: any = '';

      switch (key) {
        case 'serialNumber':
          valA = a.serialNumber !== undefined && a.serialNumber !== null ? a.serialNumber : Infinity;
          valB = b.serialNumber !== undefined && b.serialNumber !== null ? b.serialNumber : Infinity;
          return (valA - valB) * factor;

        case 'contract':
          valA = (a.contractNumber || a.purchaseOrderNumber || a.orderNumber || '').toLowerCase();
          valB = (b.contractNumber || b.purchaseOrderNumber || b.orderNumber || '').toLowerCase();
          break;

        case 'schoolName':
          valA = a.schoolName.toLowerCase();
          valB = b.schoolName.toLowerCase();
          break;

        case 'category':
          valA = (a.category || '').toLowerCase();
          valB = (b.category || '').toLowerCase();
          break;

        case 'agent':
          valA = (a.agentName || '').toLowerCase();
          valB = (b.agentName || '').toLowerCase();
          break;

        case 'orderValue':
          valA = a.orderValue;
          valB = b.orderValue;
          return (valA - valB) * factor;

        case 'company':
          valA = (a.company || '').toLowerCase();
          valB = (b.company || '').toLowerCase();
          break;

        case 'status':
          valA = a.status;
          valB = b.status;
          break;

        case 'dispatch':
          valA = a.dispatchStatus;
          valB = b.dispatchStatus;
          break;

        case 'payment':
          valA = a.paymentStatus;
          valB = b.paymentStatus;
          break;

        default:
          return 0;
      }

      if (valA < valB) return -1 * factor;
      if (valA > valB) return 1 * factor;
      return 0;
    });
  }, [filteredOrders, sortConfig]);

  // The one school the list is narrowed to (every visible row is that school's),
  // for the CB page's commission panel; null when the rows span several schools
  // or there are none.
  const singleSchoolInView = useMemo(() => {
    if (!showCommissionPaidBadge || !showCommissionPanel || filteredOrders.length === 0) return null;
    const first = filteredOrders[0];
    const sameSchool = filteredOrders.every(o => (o.schoolId || '') === (first.schoolId || '') && o.schoolName === first.schoolName);
    return sameSchool ? { schoolId: first.schoolId, schoolName: first.schoolName } : null;
  }, [showCommissionPaidBadge, showCommissionPanel, filteredOrders]);

  // Calculated Metrics for Spreadsheet Status Bar
  const totalDisplayValue = useMemo(() => {
    // Cancelled orders show "CANCELLED" instead of a value in their own row
    // (nothing was actually bought), so their value shouldn't silently still
    // count toward this total - excluded the same way for every order,
    // present or future, since this is recomputed live off current status.
    return sortedOrders.reduce((acc, o) => acc + (o.status === 'CANCELLED' ? 0 : (o.orderValue || 0)), 0);
  }, [sortedOrders]);

  const nonCancelledDisplayCount = useMemo(
    () => sortedOrders.filter(o => o.status !== 'CANCELLED').length,
    [sortedOrders]
  );

  const avgDisplayValue = useMemo(() => {
    if (nonCancelledDisplayCount === 0) return 0;
    return Math.round(totalDisplayValue / nonCancelledDisplayCount);
  }, [nonCancelledDisplayCount, totalDisplayValue]);

  const selectedValueSum = useMemo(() => {
    return orders
      .filter(o => selectedOrderIds.includes(o.orderId))
      .reduce((acc, o) => acc + (o.status === 'CANCELLED' ? 0 : (o.orderValue || 0)), 0);
  }, [orders, selectedOrderIds]);

  const selectedOrdersForDelete = useMemo(
    () => orders.filter(o => selectedOrderIds.includes(o.orderId)),
    [orders, selectedOrderIds]
  );
  // Every deletion, one order or many, needs the word DELETE typed to confirm.
  const deleteNeedsTyping = selectedOrdersForDelete.length > 0;
  const deleteConfirmed = !deleteNeedsTyping || deleteConfirmText.trim() === 'DELETE';

  const openDeleteModal = () => {
    setDeleteConfirmText('');
    setDeleteError(null);
    setDeleteModalOpen(true);
  };

  const handleConfirmBulkDelete = async () => {
    if (!isAdmin || !deleteConfirmed || isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    const failed: string[] = [];
    const deletedIds: string[] = [];
    for (const order of selectedOrdersForDelete) {
      try {
        await softDeleteOrder(order.orderId, currentUser);
        deletedIds.push(order.orderId);
      } catch (err: any) {
        failed.push(order.contractNumber || order.purchaseOrderNumber || order.orderNumber || order.orderId);
      }
    }
    setIsDeleting(false);
    // Whatever was deleted leaves the selection; anything that failed stays
    // selected so it's obvious and can be retried.
    setSelectedOrderIds(prev => prev.filter(id => !deletedIds.includes(id)));
    onOrdersUpdated?.();
    if (failed.length === 0) {
      setDeleteModalOpen(false);
      setDeleteConfirmText('');
    } else {
      setDeleteError(
        `${deletedIds.length} deleted. ${failed.length} could NOT be deleted and are still selected: ${failed.join(', ')}. Check your connection and try again.`
      );
    }
  };

  // Selection handlers
  const handleSelectAll = () => {
    const allIds = sortedOrders.map(o => o.orderId);
    const allSelected = allIds.length > 0 && allIds.every(id => selectedOrderIds.includes(id));
    if (allSelected) {
      setSelectedOrderIds([]);
    } else {
      setSelectedOrderIds(allIds);
    }
  };

  const handleToggleSelectOrder = (orderId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedOrderIds.includes(orderId)) {
      setSelectedOrderIds(selectedOrderIds.filter(id => id !== orderId));
    } else {
      setSelectedOrderIds([...selectedOrderIds, orderId]);
    }
  };

  // Export handlers
  const handleExportExcel = () => {
    const exportData = selectedOrderIds.length > 0
      ? orders.filter(o => selectedOrderIds.includes(o.orderId))
      : sortedOrders;
    exportOrdersToExcel(exportData, `GovSchool_Orders_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Downloads exactly what's on screen after the active filters - always
  // sortedOrders, deliberately ignoring any row selection (that's a
  // separate, independent action from "Export Selected" above), so this
  // button's behaviour never depends on whether a checkbox happens to be
  // ticked elsewhere on the page.
  const handleExportFilteredExcel = () => {
    exportFilteredOrdersToExcel(sortedOrders, `Funscholar_Orders_${new Date().toISOString().split('T')[0]}.xlsx`);
  };

  // Day-first display for a status-table date (dispatch, delivery, ...),
  // tolerant of the mixed formats orders were imported with (matches the
  // WhatsApp/email message wording).
  const displayStatusDate = (raw?: string | null): string => {
    const iso = toDateInputValue(raw);
    if (!iso) return '';
    const [y, m, d] = iso.split('-');
    return `${d}-${m}-${y}`;
  };

  // Helper to render sort icon in column header
  const renderSortIndicator = (key: string) => {
    if (sortConfig?.key !== key) {
      return <ArrowUpDown className="w-2.5 h-2.5 text-slate-300 group-hover:text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity" />;
    }
    return sortConfig.direction === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-amber-600 font-bold" />
    ) : (
      <ArrowDown className="w-3 h-3 text-amber-600 font-bold" />
    );
  };

  return (
    <div className="space-y-2.5 w-full">
      {/* Top Spreadsheet Operations Toolbar */}
      <div className="bg-white p-2.5 sm:p-3 rounded-xl border border-slate-200 shadow-xs space-y-2">
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5">
          {/* Universal Search Input */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Instant search: School, Contract #, S.No, Partner, Company, Docket..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 text-slate-900 focus:bg-white focus:outline-none focus:ring-2 focus:ring-amber-500 text-xs font-medium"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 justify-between md:justify-end flex-wrap">
            {/* Quick Metrics Badge */}
            <span className="text-xs font-mono font-bold px-2.5 py-1.5 rounded-lg bg-slate-100 text-slate-800 border border-slate-200 shrink-0">
              {sortedOrders.length} of {fyScopedTotal} Orders
            </span>

            {canCreateOrders && (
              <>
                <button
                  type="button"
                  onClick={onOpenNewOrder}
                  className="inline-flex items-center gap-1 text-xs font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 px-3 py-1.5 rounded-lg shadow-xs transition-colors shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Order</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Compact "premium" filter strip for mobile only - FY, School, Status
            and Clear-all as small pill chips that wrap onto a second line if
            they don't all fit, instead of the 3-4 full-width stacked rows
            the desktop filter bar below takes on a narrow screen. Reuses the
            exact same state and change handlers as that desktop bar
            (selectedFY/setSelectedFY, colSelectedSchools via the same
            CheckboxFilterDropdown, colSelectedStatuses, handleResetAllFilters)
            - only the layout for mobile is new, nothing about how filtering
            itself works changed.
            Deliberately NOT a horizontally-scrolling row (no overflow-x-auto
            here): the School chip opens an absolutely-positioned popover
            panel, and overflow-x-auto on an ancestor forces the browser to
            also clip the vertical axis (the CSS overflow-x/y coupling rule),
            which cut that panel off - this is exactly what broke the School
            filter on phones. flex-wrap avoids that trap entirely while the
            pills stay narrow enough to still read as one compact strip. */}
        <div className="sm:hidden pt-2 border-t border-slate-100 flex flex-wrap items-center gap-2">
          {/* School is first in this row on purpose: its popover panel is a
              fixed 288px wide and opens anchored to its trigger's own left
              edge (not centred on screen). Putting it first means that edge
              sits right at the card's own left padding, with the whole
              panel comfortably inside even the narrowest real phone
              screens; placed further right, the panel could run past the
              right edge of a small screen with no way to reach the rest of
              it. */}
          <div className="shrink-0 flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-full bg-gradient-to-b from-amber-50 to-amber-100/70 border border-amber-200 shadow-xs">
            <span className="text-[9.5px] font-bold uppercase tracking-wide text-amber-700">School</span>
            <CheckboxFilterDropdown
              allLabel="Schools"
              noun={{ one: 'school', many: 'schools' }}
              options={schoolOptions}
              selectedValues={colSelectedSchools}
              onChange={setColSelectedSchools}
              maxTriggerWidthClass="max-w-[108px]"
            />
          </div>

          {/* FY filter removed from mobile on purpose - desktop still has it
              (hidden sm:flex bar below, completely untouched); mobile just
              shows whatever financial year is currently selected (defaults
              to the latest one with orders) without a way to change it from
              here. */}
          <div className="shrink-0 flex items-center gap-1 pl-2.5 pr-2 py-1.5 rounded-full bg-gradient-to-b from-amber-50 to-amber-100/70 border border-amber-200 shadow-xs">
            <span className="text-[9.5px] font-bold uppercase tracking-wide text-amber-700">Status</span>
            <select
              value={colSelectedStatuses.length === 1 ? colSelectedStatuses[0] : (colSelectedStatuses.length > 1 ? 'MULTIPLE' : 'ALL')}
              onChange={(e) => {
                const val = e.target.value;
                if (val === 'ALL') setColSelectedStatuses([]);
                else if (val !== 'MULTIPLE') setColSelectedStatuses([val]);
              }}
              className="bg-transparent text-xs font-bold text-slate-800 focus:outline-none max-w-[92px]"
            >
              <option value="ALL">All Statuses</option>
              {colSelectedStatuses.length > 1 && (
                <option value="MULTIPLE">Selected ({colSelectedStatuses.length})</option>
              )}
              {statusOptions.map(opt => (
                <option key={opt.value} value={opt.value}>
                  {opt.label} ({opt.count})
                </option>
              ))}
            </select>
          </div>

          {hasAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="shrink-0 inline-flex items-center gap-1 text-amber-800 bg-white hover:bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-full text-xs font-bold shadow-xs transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>

        {/* Secondary Filter & Spreadsheet Status Bar - desktop/tablet only;
            the compact mobile version above replaces it below sm. */}
        <div className="hidden sm:flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Quick Financial Year selector */}
            <div className="flex items-center gap-1 text-slate-600">
              <span className="text-[11px] font-medium text-slate-400">FY:</span>
              <select
                value={selectedFY}
                onChange={(e) => setSelectedFY(e.target.value)}
                className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none"
              >
                <option value="ALL">All FY</option>
                <option value="2026-27">2026-27</option>
                <option value="2025-26">2025-26</option>
                <option value="2024-25">2024-25</option>
              </select>
            </div>

            {/* Quick School selector */}
            <div className="flex items-center gap-1 text-slate-600">
              <span className="text-[11px] font-medium text-slate-400">School:</span>
              {/* Tick any number of schools to show only their orders. Uses the
                  same filter state as the School Name column's funnel, so the
                  two always agree. */}
              <CheckboxFilterDropdown
                allLabel="Schools"
                noun={{ one: 'school', many: 'schools' }}
                options={schoolOptions}
                selectedValues={colSelectedSchools}
                onChange={setColSelectedSchools}
                maxTriggerWidthClass="max-w-[210px]"
              />
            </div>

            {/* Quick State selector */}
            <div className="flex items-center gap-1 text-slate-600">
              <span className="text-[11px] font-medium text-slate-400">State:</span>
              <CheckboxFilterDropdown
                allLabel="States"
                noun={{ one: 'state', many: 'states' }}
                options={stateOptions}
                selectedValues={colSelectedStates}
                onChange={setColSelectedStates}
                maxTriggerWidthClass="max-w-[160px]"
              />
            </div>

            {/* Quick Status selector */}
            <div className="flex items-center gap-1 text-slate-600">
              <span className="text-[11px] font-medium text-slate-400">Status:</span>
              <select
                value={colSelectedStatuses.length === 1 ? colSelectedStatuses[0] : (colSelectedStatuses.length > 1 ? 'MULTIPLE' : 'ALL')}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === 'ALL') setColSelectedStatuses([]);
                  else if (val !== 'MULTIPLE') setColSelectedStatuses([val]);
                }}
                className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                {colSelectedStatuses.length > 1 && (
                  <option value="MULTIPLE">Selected ({colSelectedStatuses.length})</option>
                )}
                {statusOptions.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} ({opt.count})
                  </option>
                ))}
              </select>
            </div>

            {/* Active Orders / Completed Orders - delivered but payment still
                pending vs. delivered and fully paid. A dropdown instead of
                two separate buttons since the two are mutually exclusive
                anyway - only one can be on at a time - and this takes up
                far less space in the bar. */}
            <div className="flex items-center gap-1 text-slate-600">
              <span className="text-[11px] font-medium text-slate-400">Orders:</span>
              <select
                value={filterActiveOrders ? 'ACTIVE' : filterCompletedOrders ? 'COMPLETED' : 'ALL'}
                onChange={(e) => {
                  const val = e.target.value;
                  setFilterActiveOrders(val === 'ACTIVE');
                  setFilterCompletedOrders(val === 'COMPLETED');
                }}
                className="px-2 py-1 rounded border border-slate-200 bg-white text-slate-800 text-xs font-medium focus:outline-none"
              >
                <option value="ALL">All Orders (Clear)</option>
                <option value="ACTIVE">Active Orders</option>
                <option value="COMPLETED">Completed Orders</option>
              </select>
            </div>

            {/* The two tick legends below are about columns (Dispatch &
                Courier, Value/GeM Invoice) that only exist in the desktop
                table - hidden on mobile, where the simplified card list
                doesn't show those columns at all, so there'd be nothing for
                them to explain there. "contents" keeps every child laid out
                exactly as before in this same flex-wrap row once sm: kicks
                in. (The Overdue Delivery/Payment toggle buttons that used to
                sit here were removed on request; filterOverdueDelivery/
                filterOverduePayment stay in place, just permanently false
                now with no UI control left to turn them on.) */}
            <div className="hidden sm:contents">
              {/* Dispatch & Courier tick legend - explains the CN/POD status
                  marks shown in that column, using the exact same icon +
                  color styling as the table so it reads as one system. */}
              <div className="flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                <span className="text-slate-400">Dispatch &amp; Courier:</span>
                <span className="flex items-center justify-center w-4 h-4 rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 shrink-0">
                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
                <span>CN Copy Uploaded</span>
                <span className="text-slate-300">•</span>
                <span className="flex items-center justify-center w-4 h-4 rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 shrink-0">
                  <CheckCheck className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
                <span>POD Copy Uploaded</span>
              </div>

              {/* Value column tick legend - explains the GeM Portal Invoice
                  mark shown beside the order value, same styling as above. */}
              <div className="flex items-center gap-1.5 px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[11px] text-slate-500">
                <span className="flex items-center justify-center w-4 h-4 rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 shrink-0">
                  <Check className="w-2.5 h-2.5" strokeWidth={3} />
                </span>
                <span>GeM Portal Invoice Uploaded</span>
              </div>
            </div>
          </div>

          {/* Clear all active filters indicator */}
          {hasAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetAllFilters}
              className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Clear all filters ({[
                searchQuery ? 'Search' : null,
                isContractFiltered ? 'Contract' : null,
                isSchoolFiltered ? 'School' : null,
                isCategoryFiltered ? 'Category' : null,
                isAgentFiltered ? 'Partner' : null,
                isValueFiltered ? 'Value' : null,
                isCompanyFiltered ? 'Company' : null,
                isStatusFiltered ? 'Status' : null,
                isDispatchFiltered ? 'Dispatch' : null,
                isPaymentFiltered ? 'Payment' : null,
                filterOverdueDelivery ? 'Overdue Delivery' : null,
                filterOverduePayment ? 'Overdue Payment' : null,
                selectedFY !== 'ALL' ? 'FY' : null
              ].filter(Boolean).length})</span>
            </button>
          )}

          {/* Auto-appears once 2+ filters are active - downloads exactly
              the filtered rows currently on screen as an Excel file.
              Read-only: reuses the same export function the existing
              "Export Selected" button already uses, just always on the
              filtered view instead of the row selection. */}
          {activeFilterCount >= 2 && (
            <button
              type="button"
              onClick={handleExportFilteredExcel}
              title={`Download the ${sortedOrders.length} filtered order(s) as an Excel file`}
              className="inline-flex items-center gap-1.5 text-white bg-gradient-to-br from-emerald-500 to-emerald-700 hover:from-emerald-400 hover:to-emerald-600 ring-1 ring-emerald-800/25 shadow-sm shadow-emerald-600/30 hover:shadow-md hover:shadow-emerald-600/40 hover:-translate-y-px active:translate-y-0 px-3 py-1.5 rounded-lg text-xs font-bold transition-all duration-150"
            >
              <Download className="w-3.5 h-3.5 drop-shadow-sm" />
              <span>Download Excel ({sortedOrders.length})</span>
            </button>
          )}
        </div>
      </div>

      {/* Batch Action Floating Bar if items selected */}
      {selectedOrderIds.length > 0 && !isAgent && (
        <div className="bg-slate-900 text-white px-4 py-2.5 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs animate-in fade-in duration-150 shadow-lg border border-slate-800">
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-semibold text-amber-400 whitespace-nowrap">
              {selectedOrderIds.length} {selectedOrderIds.length === 1 ? 'Order' : 'Orders'} Selected
            </span>

            {/* Bulk Change Partner Control */}
            {canManageOrders && (
              <>
                <span className="text-slate-600 hidden sm:inline">|</span>
                <div className="flex items-center gap-1.5 bg-slate-800/90 px-2.5 py-1 rounded-lg border border-slate-700">
                  <select
                    value={bulkSelectedAgentId}
                    onChange={(e) => setBulkSelectedAgentId(e.target.value)}
                    className="bg-slate-900 text-white text-xs px-2 py-1 rounded-md border border-slate-600 focus:outline-none focus:ring-1 focus:ring-amber-400 cursor-pointer"
                    disabled={isApplyingBulkAgent}
                    title="Select Partner for Bulk Reassignment"
                  >
                    <option value="">Change Partner...</option>
                    <option value="AGT-DIRECT">Direct</option>
                    {agentsList.filter(agt => agt.agentId !== 'AGT-DIRECT').map(agt => (
                      <option key={agt.agentId} value={agt.agentId}>
                        {agt.name} ({agt.agentCode})
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={handleApplyBulkAgent}
                    disabled={!bulkSelectedAgentId || isApplyingBulkAgent}
                    className={`font-bold px-3 py-1 rounded-md transition-colors flex items-center gap-1 text-xs ${
                      bulkSelectedAgentId && !isApplyingBulkAgent
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 cursor-pointer shadow-xs'
                        : 'bg-slate-700 text-slate-400 cursor-not-allowed border border-slate-600'
                    }`}
                  >
                    {isApplyingBulkAgent ? (
                      <>
                        <span className="w-3 h-3 border-2 border-slate-900 border-t-transparent rounded-full animate-spin" />
                        <span>Applying...</span>
                      </>
                    ) : (
                      <span>Apply</span>
                    )}
                  </button>
                </div>
              </>
            )}

            <span className="text-slate-600 hidden sm:inline">|</span>

            <button
              type="button"
              onClick={() => setBatchModalOpen(true)}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium px-2.5 py-1 rounded-lg transition-colors border border-slate-700 cursor-pointer"
            >
              Update Status
            </button>
            <button
              type="button"
              onClick={handleExportExcel}
              className="bg-slate-800 hover:bg-slate-700 text-slate-200 font-medium px-2.5 py-1 rounded-lg transition-colors border border-slate-700 cursor-pointer"
            >
              Export Selected
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openDeleteModal}
                className="bg-rose-600/90 hover:bg-rose-500 text-white font-semibold px-2.5 py-1 rounded-lg transition-colors border border-rose-500/60 cursor-pointer flex items-center gap-1"
                title="Delete the selected orders"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
            {isAdmin && selectedOrderIds.length >= 2 && (
              <button
                type="button"
                onClick={() => setShowCombinedPayment(true)}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold px-2.5 py-1 rounded-lg transition-colors border border-emerald-500/60 cursor-pointer"
                title="Record one payment that covers all the selected orders"
              >
                Record combined payment
              </button>
            )}
            {extraBulkAction && (
              <button
                type="button"
                onClick={() => extraBulkAction.onClick(selectedOrderIds)}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
              >
                {extraBulkAction.label}
              </button>
            )}
          </div>

          <div className="flex items-center gap-3 ml-auto">
            {bulkAgentMessage && (
              <span className="text-emerald-400 font-medium text-xs animate-in fade-in">
                {bulkAgentMessage}
              </span>
            )}
            <button
              type="button"
              onClick={() => setSelectedOrderIds([])}
              className="text-slate-400 hover:text-white font-medium cursor-pointer"
            >
              Deselect All
            </button>
          </div>
        </div>
      )}

      {/* Main Continuous Spreadsheet Viewport with Sticky Header & Resizable Columns -
          hidden on phone-width screens in favour of the simplified card list below. */}
      <div className="relative border border-slate-200 rounded-xl bg-white shadow-xs overflow-hidden hidden sm:block">
        <div className="overflow-x-auto overflow-y-auto max-h-[calc(100vh-230px)] min-h-[400px]">
          <table className="w-full text-left text-xs border-collapse table-fixed">
            {/* Sticky Header Row */}
            <thead className="sticky top-0 z-20 bg-slate-100/95 backdrop-blur-xs border-b border-slate-200 text-slate-700 font-bold uppercase text-[11px] select-none shadow-2xs">
              <tr>
                {/* 1. Select Checkbox Column */}
                {!isAgent && (
                  <th
                    style={freezeCheckboxColumn ? { width: widths.select, minWidth: widths.select, left: 0 } : { width: widths.select, minWidth: widths.select }}
                    className={`px-2 py-2.5 text-center relative border-r border-slate-200/60 bg-slate-100 ${freezeCheckboxColumn ? 'sticky z-30 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.15)]' : ''}`}
                  >
                    <button
                      type="button"
                      onClick={handleSelectAll}
                      className="text-slate-500 hover:text-slate-800 flex items-center justify-center mx-auto"
                      title={sortedOrders.length > 0 && sortedOrders.every(o => selectedOrderIds.includes(o.orderId)) ? "Deselect all" : "Select all displayed orders"}
                    >
                      {sortedOrders.length > 0 && sortedOrders.every(o => selectedOrderIds.includes(o.orderId)) ? (
                        <CheckSquare className="w-3.5 h-3.5 text-amber-600" />
                      ) : (
                        <Square className="w-3.5 h-3.5 text-slate-400" />
                      )}
                    </button>
                  </th>
                )}

                {/* 2. SL. NO. Column (Independent) */}
                <th
                  style={{ width: widths.serialNumber, minWidth: widths.serialNumber }}
                  className="px-2 py-2.5 text-center relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div
                    onClick={() => handleSort('serialNumber')}
                    className="flex items-center justify-center gap-1 cursor-pointer hover:text-slate-950"
                    title="Sort by Serial Number"
                  >
                    <span>Sl. No.</span>
                    {renderSortIndicator('serialNumber')}
                  </div>
                  {/* Column Resize Handle */}
                  <div
                    onMouseDown={(e) => startResize('serialNumber', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 3. S.NO. / CONTRACT Column */}
                <th
                  style={{ width: widths.contract, minWidth: widths.contract }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('contract')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Contract / GeM Order Number"
                    >
                      <span>S.No. / Contract</span>
                      {renderSortIndicator('contract')}
                    </div>
                    <ColumnFilterPopover
                      columnId="contract"
                      title="Contract / Order"
                      filterType="text"
                      isActive={isContractFiltered}
                      isOpen={openPopoverId === 'contract'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'contract' ? null : 'contract')}
                      onClose={() => setOpenPopoverId(null)}
                      textValue={colContractSearch}
                      onTextChange={setColContractSearch}
                      sortDirection={sortConfig?.key === 'contract' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'contract', direction: dir });
                      }}
                      onClearFilter={() => setColContractSearch('')}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('contract', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 4. SCHOOL NAME Column (Wrapped, Fully Readable) */}
                <th
                  style={{ width: widths.schoolName, minWidth: widths.schoolName }}
                  className="px-3 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('schoolName')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950"
                      title="Sort by School Name"
                    >
                      <span>School Name</span>
                      {renderSortIndicator('schoolName')}
                    </div>
                    <ColumnFilterPopover
                      columnId="schoolName"
                      title="School Name"
                      filterType="multi-select"
                      isActive={isSchoolFiltered}
                      isOpen={openPopoverId === 'schoolName'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'schoolName' ? null : 'schoolName')}
                      onClose={() => setOpenPopoverId(null)}
                      options={schoolOptions}
                      selectedValues={colSelectedSchools}
                      onMultiSelectChange={setColSelectedSchools}
                      sortDirection={sortConfig?.key === 'schoolName' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'schoolName', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedSchools([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('schoolName', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 5. CATEGORY Column */}
                <th
                  style={{ width: widths.category, minWidth: widths.category }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('category')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Category"
                    >
                      <span>Category</span>
                      {renderSortIndicator('category')}
                    </div>
                    <ColumnFilterPopover
                      columnId="category"
                      title="Category"
                      filterType="multi-select"
                      isActive={isCategoryFiltered}
                      isOpen={openPopoverId === 'category'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'category' ? null : 'category')}
                      onClose={() => setOpenPopoverId(null)}
                      options={categoryOptions}
                      selectedValues={colSelectedCategories}
                      onMultiSelectChange={setColSelectedCategories}
                      sortDirection={sortConfig?.key === 'category' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'category', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedCategories([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('category', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 6. AGENT Column (if not agent role) */}
                {!isAgent && (
                  <th
                    style={{ width: widths.agent, minWidth: widths.agent }}
                    className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <div
                        onClick={() => handleSort('agent')}
                        className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                        title="Sort by Regional Partner"
                      >
                        <span>Partner</span>
                        {renderSortIndicator('agent')}
                      </div>
                      <ColumnFilterPopover
                        columnId="agent"
                        title="Regional Partner"
                        filterType="multi-select"
                        isActive={isAgentFiltered}
                        isOpen={openPopoverId === 'agent'}
                        onOpenToggle={() => setOpenPopoverId(prev => prev === 'agent' ? null : 'agent')}
                        onClose={() => setOpenPopoverId(null)}
                        options={agentOptions}
                        selectedValues={colSelectedAgents}
                        onMultiSelectChange={setColSelectedAgents}
                        sortDirection={sortConfig?.key === 'agent' ? sortConfig.direction : null}
                        onSortChange={(dir) => {
                          if (!dir) setSortConfig(null);
                          else setSortConfig({ key: 'agent', direction: dir });
                        }}
                        onClearFilter={() => setColSelectedAgents([])}
                      />
                    </div>
                    <div
                      onMouseDown={(e) => startResize('agent', e)}
                      className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                      title="Drag to resize column"
                    />
                  </th>
                )}

                {/* 7. VALUE (₹) Column (Left-Aligned, GST-Inclusive) */}
                <th
                  style={{ width: widths.orderValue, minWidth: widths.orderValue }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group text-left"
                >
                  <div className="flex items-center justify-start gap-1">
                    <div
                      onClick={() => handleSort('orderValue')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 font-bold"
                      title="Sort by Order Value"
                    >
                      <span>Value (₹)</span>
                      {renderSortIndicator('orderValue')}
                    </div>
                    <ColumnFilterPopover
                      columnId="orderValue"
                      title="Order Value (₹)"
                      filterType="numeric"
                      isActive={isValueFiltered}
                      isOpen={openPopoverId === 'orderValue'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'orderValue' ? null : 'orderValue')}
                      onClose={() => setOpenPopoverId(null)}
                      numericValue={colValueFilter}
                      onNumericChange={setColValueFilter}
                      sortDirection={sortConfig?.key === 'orderValue' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'orderValue', direction: dir });
                      }}
                      onClearFilter={() => setColValueFilter({ mode: 'ANY' })}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('orderValue', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 8. COMPANY Column */}
                <th
                  style={{ width: widths.company, minWidth: widths.company }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('company')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Billing Company"
                    >
                      <span>Company</span>
                      {renderSortIndicator('company')}
                    </div>
                    <ColumnFilterPopover
                      columnId="company"
                      title="Company"
                      filterType="multi-select"
                      isActive={isCompanyFiltered}
                      isOpen={openPopoverId === 'company'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'company' ? null : 'company')}
                      onClose={() => setOpenPopoverId(null)}
                      options={companyOptions}
                      selectedValues={colSelectedCompanies}
                      onMultiSelectChange={setColSelectedCompanies}
                      sortDirection={sortConfig?.key === 'company' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'company', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedCompanies([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('company', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 9. STATUS Column */}
                <th
                  style={{ width: widths.status, minWidth: widths.status }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('status')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Status"
                    >
                      <span>Status</span>
                      {renderSortIndicator('status')}
                    </div>
                    <ColumnFilterPopover
                      columnId="status"
                      title="Order Status"
                      filterType="multi-select"
                      isActive={isStatusFiltered}
                      isOpen={openPopoverId === 'status'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'status' ? null : 'status')}
                      onClose={() => setOpenPopoverId(null)}
                      options={statusOptions}
                      selectedValues={colSelectedStatuses}
                      onMultiSelectChange={setColSelectedStatuses}
                      sortDirection={sortConfig?.key === 'status' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'status', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedStatuses([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('status', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 10. DISPATCH & COURIER Column */}
                <th
                  style={{ width: widths.dispatch, minWidth: widths.dispatch }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('dispatch')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Dispatch Status. ✓ = CN Copy uploaded, ✓✓ = POD Copy uploaded"
                    >
                      <span>Dispatch &amp; Courier</span>
                      {renderSortIndicator('dispatch')}
                    </div>
                    <ColumnFilterPopover
                      columnId="dispatch"
                      title="Dispatch"
                      filterType="multi-select"
                      isActive={isDispatchFiltered}
                      isOpen={openPopoverId === 'dispatch'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'dispatch' ? null : 'dispatch')}
                      onClose={() => setOpenPopoverId(null)}
                      options={dispatchOptions}
                      selectedValues={colSelectedDispatchStatuses}
                      onMultiSelectChange={setColSelectedDispatchStatuses}
                      sortDirection={sortConfig?.key === 'dispatch' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'dispatch', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedDispatchStatuses([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('dispatch', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 11. PAYMENT Column */}
                <th
                  style={{ width: widths.payment, minWidth: widths.payment }}
                  className="px-2.5 py-2.5 relative border-r border-slate-200/60 bg-slate-100 group"
                >
                  <div className="flex items-center justify-between gap-1">
                    <div
                      onClick={() => handleSort('payment')}
                      className="flex items-center gap-1 cursor-pointer hover:text-slate-950 truncate"
                      title="Sort by Payment Status"
                    >
                      <span>Payment</span>
                      {renderSortIndicator('payment')}
                    </div>
                    <ColumnFilterPopover
                      columnId="payment"
                      title="Payment"
                      filterType="multi-select"
                      isActive={isPaymentFiltered}
                      isOpen={openPopoverId === 'payment'}
                      onOpenToggle={() => setOpenPopoverId(prev => prev === 'payment' ? null : 'payment')}
                      onClose={() => setOpenPopoverId(null)}
                      options={paymentOptions}
                      selectedValues={colSelectedPaymentStatuses}
                      onMultiSelectChange={setColSelectedPaymentStatuses}
                      sortDirection={sortConfig?.key === 'payment' ? sortConfig.direction : null}
                      onSortChange={(dir) => {
                        if (!dir) setSortConfig(null);
                        else setSortConfig({ key: 'payment', direction: dir });
                      }}
                      onClearFilter={() => setColSelectedPaymentStatuses([])}
                    />
                  </div>
                  <div
                    onMouseDown={(e) => startResize('payment', e)}
                    className="absolute right-0 top-0 bottom-0 w-2 cursor-col-resize hover:bg-amber-400 z-10 transition-colors"
                    title="Drag to resize column"
                  />
                </th>

                {/* 12. ACTION Column */}
                <th
                  style={{ width: widths.action, minWidth: widths.action }}
                  className="px-2 py-2.5 text-right w-14 bg-slate-100"
                >
                  Action
                </th>
              </tr>
            </thead>

            {/* Continuous Spreadsheet Rows (All Orders, Zero Pagination Limit) */}
            <tbody className="divide-y divide-slate-100">
              {sortedOrders.length === 0 ? (
                <tr>
                  <td colSpan={isAgent ? 11 : 12} className="py-16 text-center text-slate-500 bg-white">
                    <div className="max-w-md mx-auto space-y-2.5">
                      <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto text-slate-400">
                        <Search className="w-6 h-6" />
                      </div>
                      {requireSchoolSelection && !searchQuery.trim() && !isSchoolFiltered ? (
                        <>
                          <div className="font-bold text-slate-800 text-sm">Search or select a school to begin</div>
                          <p className="text-xs text-slate-500">
                            Use the search bar or the School filter above to find the school you want to record a payment for.
                          </p>
                        </>
                      ) : (
                        <>
                          <div className="font-bold text-slate-800 text-sm">No orders match your filter criteria</div>
                          <p className="text-xs text-slate-500">
                            Try adjusting or clearing your column filters to display matching orders from the registry.
                          </p>
                        </>
                      )}
                      {hasAnyFilterActive && (
                        <button
                          type="button"
                          onClick={handleResetAllFilters}
                          className="mt-3 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 transition-colors"
                        >
                          Clear All Filters
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                sortedOrders.map((order, idx) => {
                  const isSelected = selectedOrderIds.includes(order.orderId);
                  // Number by this order's position among ALL active orders, not its
                  // position within whatever search/filter is currently applied - a
                  // search narrowing the list to one match must still show that order's
                  // real SL. NO. (e.g. 148), not "1" just because it's the only row on
                  // screen. Agents only ever receive their own already-scoped order list
                  // (Firestore security rules don't allow fetching the full one), so
                  // there's no true global position available to them - keep their
                  // original in-list position numbering, the best available fallback.
                  const serialNum = isAgent ? idx + 1 : (getDisplaySerialNo(order, allOrders ?? orders) ?? idx + 1);
                  const contractId = order.contractNumber || order.purchaseOrderNumber || order.orderNumber;
                  const isDeliveryOverdue =
                    order.expectedDeliveryDate &&
                    order.expectedDeliveryDate < todayStr &&
                    order.deliveryStatus !== 'Delivered' &&
                    order.status !== 'DELIVERED' &&
                    order.status !== 'CANCELLED';
                  // Delivered, but payment still not fully received 7+ days
                  // later - same rule as the critical bell alert, so the two
                  // always agree with each other.
                  const isPaymentOverdueSinceDelivery =
                    !!order.actualDeliveryDate &&
                    order.status !== 'CANCELLED' &&
                    order.paymentStatus !== 'PAID' &&
                    Date.now() - new Date(order.actualDeliveryDate).getTime() >= 7 * 24 * 60 * 60 * 1000;

                  return (
                    <tr
                      key={order.orderId}
                      onClick={() => onSelectOrder(order)}
                      className={`group hover:bg-amber-50/40 cursor-pointer transition-colors border-b border-slate-100 ${
                        isSelected ? 'bg-amber-50/60' : idx % 2 === 1 ? 'bg-slate-50/30' : 'bg-white'
                      }`}
                    >
                      {/* Checkbox */}
                      {!isAgent && (
                        <td
                          style={freezeCheckboxColumn ? { width: widths.select, left: 0 } : { width: widths.select }}
                          className={`px-2 py-2 text-center align-middle border-r border-slate-100 ${
                            // Fully opaque, uniform grey - no zebra/selection
                            // tint here, and no fractional-opacity Tailwind
                            // classes (bg-x/60 etc.) - those let scrolled
                            // content behind the sticky cell bleed through
                            // during a horizontal scroll, showing up as a
                            // ghosting/"mirror" effect.
                            freezeCheckboxColumn ? 'sticky z-10 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.1)] bg-slate-100' : ''
                          }`}
                          onClick={(e) => handleToggleSelectOrder(order.orderId, e)}
                        >
                          <button type="button" className="text-slate-400 hover:text-slate-700 flex items-center justify-center mx-auto">
                            {isSelected ? (
                              <CheckSquare className="w-3.5 h-3.5 text-amber-600" />
                            ) : (
                              <Square className="w-3.5 h-3.5 text-slate-300" />
                            )}
                          </button>
                        </td>
                      )}

                      {/* SL. NO. (Distinct, Independent Sequential Field) */}
                      <td
                        style={{ width: widths.serialNumber }}
                        className="px-2 py-2 text-center align-middle border-r border-slate-100 whitespace-nowrap"
                      >
                        <span
                          className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md bg-slate-100 text-slate-900 font-bold text-xs font-mono border border-slate-200/90 shadow-2xs"
                          title={`Serial No. ${serialNum}`}
                        >
                          {serialNum}
                        </span>
                      </td>

                      {/* S.NO. / CONTRACT */}
                      <td
                        style={{ width: widths.contract }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100"
                      >
                        <div className="font-mono font-bold text-slate-900 text-xs break-all leading-snug" title={contractId}>
                          {contractId}
                        </div>
                        <div className="text-[10.5px] text-slate-500 font-mono mt-0.5">
                          {order.financialYear || '2026-27'}
                        </div>
                      </td>

                      {/* SCHOOL NAME (Multiline Wrapping, Full Visibility, No Truncation) */}
                      <td
                        style={{ width: widths.schoolName }}
                        className={`px-3 py-2 align-middle border-r border-slate-100 ${
                          isPaymentOverdueSinceDelivery ? 'bg-rose-50/50' : ''
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          {isPaymentOverdueSinceDelivery && (
                            <span
                              className="relative shrink-0 mt-1"
                              title="Payment overdue: 7+ days since delivery, not yet received"
                            >
                              <span className="absolute inset-0 rounded-full bg-rose-500 animate-ping opacity-60" />
                              <span className="relative block w-2 h-2 rounded-full bg-rose-600 ring-2 ring-rose-200" />
                            </span>
                          )}
                          <div className="min-w-0 flex-1">
                            <div
                              className={`font-semibold text-xs whitespace-normal break-words leading-relaxed ${
                                isPaymentOverdueSinceDelivery ? 'text-rose-950' : 'text-slate-900'
                              }`}
                              title={order.schoolName}
                            >
                              {order.schoolName}
                            </div>
                            {order.district && order.state && (
                              <div className="text-[10.5px] text-slate-500 mt-0.5 whitespace-normal break-words leading-tight">
                                {order.district}, {order.state}
                              </div>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* CATEGORY */}
                      <td
                        style={{ width: widths.category }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100"
                      >
                        <div className="text-slate-800 text-xs whitespace-normal break-words leading-tight font-medium" title={order.category}>
                          {order.category}
                        </div>
                      </td>

                      {/* AGENT */}
                      {!isAgent && (
                        <td
                          style={{ width: widths.agent }}
                          className="px-2.5 py-2 align-middle border-r border-slate-100"
                        >
                          <div className="font-semibold text-slate-900 text-xs whitespace-normal break-words leading-tight" title={order.agentName}>
                            {order.agentName}
                          </div>
                          <div className="text-[10px] text-slate-400 font-mono mt-0.5">{order.agentCode}</div>
                        </td>
                      )}

                      {/* VALUE (₹) (Left-Aligned, GST-Inclusive Final Figure) */}
                      <td
                        style={{ width: widths.orderValue }}
                        className="px-3 py-2 text-left font-mono whitespace-nowrap align-middle border-r border-slate-100"
                      >
                        {order.status === 'CANCELLED' ? (
                          <div className="font-bold text-rose-600 text-xs">CANCELLED</div>
                        ) : (
                          <div className="font-bold text-slate-950 text-xs flex items-center gap-1.5">
                            <CurrencyFormatter amount={order.orderValue} />
                            {!!order.gemInvoiceUrl && (
                              <span
                                title="GeM Portal Invoice uploaded"
                                className="flex items-center justify-center w-4 h-4 rounded-full bg-emerald-50 text-emerald-600 ring-1 ring-emerald-200 shrink-0"
                              >
                                <Check className="w-2.5 h-2.5" strokeWidth={3} />
                              </span>
                            )}
                            {showCommissionPaidBadge && commissionPaidOrderIds.has(order.orderId) && (
                              <span
                                title="Commission Paid"
                                className="flex items-center justify-center h-4 min-w-[1.15rem] px-1 rounded-full bg-gradient-to-br from-violet-500 to-fuchsia-600 text-white text-[9px] font-black tracking-tight shadow-sm ring-1 ring-white/40 shrink-0"
                              >
                                CB
                              </span>
                            )}
                          </div>
                        )}
                      </td>

                      {/* COMPANY */}
                      <td
                        style={{ width: widths.company }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100 whitespace-nowrap"
                      >
                        <span className="font-semibold text-slate-700 text-xs block">
                          {order.company || 'FIPL'}
                        </span>
                      </td>

                      {/* STATUS */}
                      <td
                        style={{ width: widths.status }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100 whitespace-nowrap"
                      >
                        <div className="flex flex-col gap-1 items-start">
                          <StatusBadge status={order.status} type="order" compact />
                          {order.status === 'DISPATCHED' && displayStatusDate(order.dispatchDate) && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200">
                              {displayStatusDate(order.dispatchDate)}
                            </div>
                          )}
                          {order.status === 'PARTIALLY_DISPATCHED' && displayStatusDate(order.dispatchDate) && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                              {displayStatusDate(order.dispatchDate)}
                            </div>
                          )}
                          {order.status === 'DELIVERED' && displayStatusDate(order.actualDeliveryDate) && (
                            <div className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200">
                              {displayStatusDate(order.actualDeliveryDate)}
                            </div>
                          )}
                          {!isAgent && isAdmin && order.procurementStatus && (
                            <OrderProcurementBadge status={order.procurementStatus} size="sm" />
                          )}
                        </div>
                      </td>

                      {/* DISPATCH & COURIER */}
                      <td
                        style={{ width: widths.dispatch }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100 whitespace-nowrap"
                      >
                        <div className="flex items-center gap-1.5">
                          <TrackingLink courierName={order.courierName} docketNumber={order.docketNumber} compact />
                          {/* Sent in more than one shipment - the link above already
                              shows the LATEST docket; this flags how many earlier
                              ones aren't shown here, with their details on hover. */}
                          {order.shipments && order.shipments.length > 1 && (
                            <span
                              className="text-[10px] font-bold text-purple-700 bg-purple-50 border border-purple-200 px-1 py-0.5 rounded shrink-0"
                              title={`${order.shipments.length} shipments sent for this order:\n${order.shipments
                                .map(s => `#${s.shipmentNo}: ${s.courierName} - ${s.docketNumber || 'no docket'} (${s.numberOfBoxes || '1'} box)`)
                                .join('\n')}`}
                            >
                              +{order.shipments.length - 1}
                            </span>
                          )}
                          <DispatchDocStatus cnUploaded={!!order.cnCopyUrl} podUploaded={!!order.podCopyUrl} />
                          {isDeliveryOverdue && (
                            <span className="text-[10px] text-rose-600 font-bold flex items-center gap-0.5 shrink-0" title="Delivery Overdue">
                              <AlertCircle className="w-2.5 h-2.5 text-rose-600" />
                              <span>Overdue</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* PAYMENT */}
                      <td
                        style={{ width: widths.payment, maxWidth: widths.payment }}
                        className="px-2.5 py-2 align-middle border-r border-slate-100 overflow-hidden"
                      >
                        <div className="leading-tight max-w-full">
                          <StatusBadge
                            status={order.status === 'CANCELLED' ? 'CANCELLED' : order.paymentStatus}
                            type="payment"
                            compact
                          />
                          {order.status !== 'CANCELLED' && order.paymentStatus !== 'PAID' && (
                            <div className="text-[10px] font-mono text-slate-500 mt-0.5 truncate max-w-full" title={`Due: ₹${(order.amountPending ?? order.orderValue).toLocaleString('en-IN')}`}>
                              Due: <CurrencyFormatter amount={order.amountPending ?? order.orderValue} />
                            </div>
                          )}
                        </div>
                      </td>

                      {/* ACTION */}
                      <td
                        style={{ width: widths.action }}
                        className="px-2 py-2 text-right whitespace-nowrap align-middle"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="flex items-center justify-end gap-1">
                          {isAdmin && (order.status === 'DISPATCHED' || order.status === 'DELIVERED') && (
                            <WhatsAppButton
                              order={order}
                              schoolPhones={[schoolsById.get(order.schoolId)?.phone, schoolsById.get(order.schoolId)?.contactPhone]}
                            />
                          )}
                          {/* Closed orders are included here (and not for WhatsApp) because
                              that's when TDS has typically been deducted; the button still
                              hides itself when the order has no email type to offer. */}
                          {isAdmin && (order.status === 'DISPATCHED' || order.status === 'DELIVERED' || order.status === 'CLOSED') && (
                            <EmailButton
                              order={order}
                              schoolEmails={[schoolsById.get(order.schoolId)?.email]}
                              hasTds={tdsOrderIds.has(order.orderId)}
                            />
                          )}
                          {!isAgent && (
                            <button
                              type="button"
                              onClick={() => setNotesOrder(order)}
                              title="Notes"
                              className="inline-flex items-center justify-center w-6 h-6 shrink-0 rounded-md text-white bg-gradient-to-br from-[#FFC04D] to-[#D98C1F] ring-1 ring-amber-700/25 shadow-sm shadow-amber-600/30 hover:from-[#FFB32E] hover:to-[#C47B12] hover:shadow-md hover:shadow-amber-600/40 hover:-translate-y-px active:translate-y-0 transition-all duration-150 cursor-pointer"
                            >
                              <StickyNote className="w-3.5 h-3.5 drop-shadow-sm" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {notesOrder && (
          <OrderNotesModal order={notesOrder} currentUser={currentUser} onClose={() => setNotesOrder(null)} />
        )}

        {/* Excel / Google Sheets Spreadsheet Footer Bar */}
        <div className="px-4 py-2.5 bg-slate-50/95 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600 select-none">
          <div className="flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-1.5 font-semibold text-slate-700">
              <span>Showing:</span>
              <span className="font-mono text-slate-950 font-bold bg-white px-2 py-0.5 rounded border border-slate-200">
                {sortedOrders.length}
              </span>
              <span>of {fyScopedTotal} total orders</span>
            </div>

            {hasAnyFilterActive && (
              <span className="text-amber-800 text-[11px] font-medium bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                Filtered view active
              </span>
            )}
          </div>

          {/* Real-time Financial Calculations on Displayed Rows */}
          <div className="flex items-center gap-3 sm:gap-5 flex-wrap font-mono text-xs">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 uppercase font-sans font-semibold text-[10.5px]">Total Value:</span>
              <span className="font-bold text-slate-900">
                ₹{totalDisplayValue.toLocaleString('en-IN')}
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400 uppercase font-sans font-semibold text-[10.5px]">Avg Order:</span>
              <span className="font-semibold text-slate-700">
                ₹{avgDisplayValue.toLocaleString('en-IN')}
              </span>
            </div>

            {selectedOrderIds.length > 0 && (
              <div className="flex items-center gap-1.5 text-amber-700 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                <span className="font-sans font-semibold text-[10.5px]">Selected ({selectedOrderIds.length}):</span>
                <span className="font-bold">₹{selectedValueSum.toLocaleString('en-IN')}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Simplified card list for phone-width screens only: SL No., school name,
          category and status. Search and the filters above still narrow this
          list the same way they narrow the full table; tapping a card opens
          the same order detail as a row click does on desktop. Batch actions
          (bulk select, batch status update) stay desktop-only - there is no
          checkbox or selection affordance here by design. */}
      <div className="sm:hidden space-y-2">
        {sortedOrders.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white px-4 py-10 text-center text-slate-500">
            <div className="font-bold text-slate-800 text-sm">
              {requireSchoolSelection && !searchQuery.trim() && !isSchoolFiltered
                ? 'Search or select a school to begin'
                : 'No orders match your filter criteria'}
            </div>
            {hasAnyFilterActive && (
              <button
                type="button"
                onClick={handleResetAllFilters}
                className="mt-3 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 transition-colors"
              >
                Clear All Filters
              </button>
            )}
          </div>
        ) : (
          sortedOrders.map((order, idx) => {
            const serialNum = isAgent ? idx + 1 : (getDisplaySerialNo(order, allOrders ?? orders) ?? idx + 1);
            return (
              <button
                key={order.orderId}
                type="button"
                onClick={() => onSelectOrder(order)}
                className="w-full text-left rounded-xl border border-slate-200 bg-white px-3.5 py-3 shadow-xs cursor-pointer hover:border-amber-300 hover:bg-amber-50/40 active:bg-amber-50/60 transition-colors"
              >
                {/* Single compact row instead of three stacked ones: SL No.,
                    school name and category all sit in the left column
                    (min-w-0, so it's the side that shrinks/wraps), status
                    and the order value stack in the right column (shrink-0,
                    stays at its own small natural width). That left/right
                    split is what keeps the status badge safe from the
                    school name - the LEFT side always gives way first in
                    a flex row, never the shrink-0 side - so merging
                    everything onto one row doesn't reintroduce the
                    crowding/cropping that having them share a single line
                    used to cause; the school name just has its own
                    dedicated block now instead of being inline with the
                    SL number the way it originally was. */}
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span
                      className="inline-flex items-center justify-center min-w-[26px] h-6 px-1.5 rounded-md bg-slate-100 text-slate-900 font-bold text-xs font-mono border border-slate-200/90 shrink-0 mt-0.5"
                      title={`Serial No. ${serialNum}`}
                    >
                      {serialNum}
                    </span>
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-slate-900 leading-snug break-words">
                        {order.schoolName}
                      </div>
                      {/* Category as a yellow-highlighter chip (mobile cards
                          only) - was plain small grey text and hard to see;
                          this gives it its own colour and weight so it
                          reads at a glance. */}
                      <span className="inline-flex items-center gap-1 mt-1 px-2 py-1 rounded-lg bg-yellow-300 border border-yellow-400 text-slate-900 text-[11px] font-bold break-words shadow-sm">
                        <Tag className="w-3 h-3 shrink-0 text-amber-800" />
                        {order.category}
                      </span>
                    </div>
                  </div>
                  {/* Status and the order value share this top-right column,
                      value stacked under the badge - same spot the badge has
                      always been in. Mirrors the desktop table's own
                      CANCELLED-vs-value rule so the two screens always agree. */}
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <StatusBadge status={order.status} type="order" compact />
                    {order.status === 'PARTIALLY_DISPATCHED' && displayStatusDate(order.dispatchDate) && (
                      <div className="inline-flex items-center gap-1 text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200">
                        {displayStatusDate(order.dispatchDate)}
                      </div>
                    )}
                    {order.status === 'CANCELLED' ? (
                      <span className="text-[11px] font-bold text-rose-600">CANCELLED</span>
                    ) : (
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-gradient-to-r from-slate-800 to-slate-700 shadow-sm ring-1 ring-slate-600/40">
                        <CurrencyFormatter
                          amount={order.orderValue}
                          className="text-sm font-extrabold text-white tracking-tight"
                        />
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>

      {/* CB page only: the school's commission payments, under the order table */}
      {singleSchoolInView && (
        <SchoolCommissionPanel
          payments={commissionPayments}
          schoolId={singleSchoolInView.schoolId}
          schoolName={singleSchoolInView.schoolName}
          orders={allOrders ?? orders}
        />
      )}

      {/* Bulk Delete Confirmation Modal (admins only) */}
      {showCombinedPayment && isAdmin && selectedOrdersForDelete.length >= 2 && (
        <CombinedPaymentModal
          selectedOrders={selectedOrdersForDelete}
          allOrders={orders}
          currentUser={currentUser}
          onClose={() => setShowCombinedPayment(false)}
          onRecorded={() => {
            setSelectedOrderIds([]);
            onOrdersUpdated?.();
          }}
        />
      )}

      {deleteModalOpen && isAdmin && (
        <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full overflow-hidden">
            <div className="px-5 py-4 bg-rose-50 border-b border-rose-100 flex items-start gap-3">
              <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <Trash2 className="w-4 h-4" />
              </span>
              <div>
                <h3 className="font-bold text-slate-900 text-sm">
                  Delete {selectedOrdersForDelete.length} {selectedOrdersForDelete.length === 1 ? 'order' : 'orders'}?
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  {selectedOrdersForDelete.length === 1 ? 'This order' : 'These orders'} will be removed from the site and can't be brought back from the app.
                </p>
              </div>
            </div>

            <div className="px-5 py-3 space-y-3 text-xs">
              <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-slate-50 divide-y divide-slate-100">
                {selectedOrdersForDelete.map(o => (
                  <div key={o.orderId} className="px-3 py-1.5 flex items-center justify-between gap-3">
                    <span className="font-mono font-semibold text-slate-800 truncate">
                      {o.contractNumber || o.purchaseOrderNumber || o.orderNumber || o.orderId}
                    </span>
                    <span className="text-slate-500 truncate">{o.schoolName}</span>
                  </div>
                ))}
              </div>

              {deleteNeedsTyping && (
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Type <span className="font-mono text-rose-600">DELETE</span> to confirm
                  </label>
                  <input
                    type="text"
                    value={deleteConfirmText}
                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                    disabled={isDeleting}
                    autoFocus
                    placeholder="DELETE"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono text-sm focus:outline-none focus:ring-2 focus:ring-rose-400"
                  />
                </div>
              )}

              {deleteError && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-700">{deleteError}</div>
              )}
            </div>

            <div className="px-5 py-3 border-t border-slate-100 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteModalOpen(false)}
                disabled={isDeleting}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 disabled:opacity-50"
              >
                {deleteError ? 'Close' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDelete}
                disabled={!deleteConfirmed || isDeleting}
                className={`px-4 py-1.5 text-xs font-semibold rounded-lg shadow-sm flex items-center gap-1.5 transition-colors ${
                  deleteConfirmed && !isDeleting
                    ? 'bg-rose-600 hover:bg-rose-500 text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                }`}
              >
                {isDeleting ? (
                  <>
                    <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Deleting...</span>
                  </>
                ) : (
                  <span>{deleteError ? 'Retry' : 'Delete'}</span>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Batch Status Update Modal */}
      {batchModalOpen && (
        <div className="fixed inset-0 bg-slate-950/40 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-900 text-sm">Batch Update Status</h3>
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Update status for <span className="font-bold text-slate-900">{selectedOrderIds.length}</span> selected orders at once.
            </p>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">New Order Status</label>
              <select
                value={batchTargetStatus}
                onChange={(e) => setBatchTargetStatus(e.target.value as OrderStatus)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white font-medium"
              >
                <option value="PO_RECEIVED">PO Received</option>
                <option value="PROCESSING">Processing</option>
                <option value="READY_FOR_DISPATCH">Ready for Dispatch</option>
                <option value="DISPATCHED">Dispatched</option>
                <option value="DELIVERED">Delivered</option>
                <option value="CLOSED">Closed</option>
                <option value="CANCELLED">Cancelled</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBatchModalOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onBatchStatusUpdate(selectedOrderIds, batchTargetStatus);
                  setSelectedOrderIds([]);
                  setBatchModalOpen(false);
                }}
                className="px-4 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg shadow-sm"
              >
                Confirm Batch Update
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
