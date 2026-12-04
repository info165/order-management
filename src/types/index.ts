/**
 * Core TypeScript Definitions for Government School Order Management & Agent Portal
 */

export * from './inventory';
import { OrderProcurementStatus } from './inventory';

export type UserRole = 'SUPER_ADMIN' | 'ADMIN' | 'DATA_ENTRY_OPERATOR' | 'ACCOUNTS' | 'DISPATCH' | 'AGENT';

export interface UserProfile {
  userId: string;
  name: string;
  email: string;
  username?: string;
  password?: string;
  phone?: string;
  role: UserRole;
  agentId?: string; // Links to Agent if role is AGENT
  agentCode?: string;
  state?: string;
  isActive: boolean;
  issuedBy?: string; // Super Admin who issued credentials
  issuedAt?: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string;
  mustChangePassword?: boolean;
  // The Firebase Authentication UID for this account, once a real session has
  // been established for it. Firestore's security rules key role lookups off
  // request.auth.uid, so this is also mirrored as the doc ID at users/{uid}.
  firebaseUid?: string;
}

export interface IssuedCredential {
  userId: string;
  name: string;
  email: string;
  username?: string;
  password?: string;
  role: UserRole;
  agentId?: string;
  agentCode?: string;
  state?: string;
  phone?: string;
  isActive: boolean;
  issuedBy: string;
  issuedAt: string;
  notes?: string;
}

export interface Agent {
  agentId: string;
  agentCode: string; // e.g., AGT-0001
  name: string;
  email: string;
  phone: string;
  state?: string;
  companyName?: string;
  address?: string;
  isActive: boolean;
  userId?: string;
  notes?: string;
  commissionRate?: number; // Optional internal commission percentage
  commissionPercentage?: number;
  createdAt: string;
  updatedAt: string;
}

export type SchoolType = 'Kendriya Vidyalaya' | 'Jawahar Navodaya Vidyalaya' | 'PM SHRI School' | 'Government School' | 'State Model School' | 'Other';

export interface School {
  schoolId: string;
  schoolName: string;
  schoolType: SchoolType;
  schoolCode?: string;
  udiseCode?: string;
  address?: string;
  city?: string;
  district?: string;
  state: string;
  pinCode?: string;
  pincode?: string;
  principalName?: string;
  contactPerson?: string;
  phone?: string;
  contactPhone?: string;
  email?: string;
  // The school's TAN (Tax Deduction Account Number) - optional, edited in the
  // School Registry.
  tan?: string;
  region?: string;
  status?: string;
  isActive?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Product {
  productId: string;
  name: string;
  category: string;
  subcategory?: string;
  description?: string;
  sku?: string;
  hsnCode?: string;
  unit?: string;
  defaultPrice?: number;
  standardPrice?: number;
  taxRate?: number;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type OrderStatus =
  | 'PO_PENDING'
  | 'PO_RECEIVED'
  | 'PO_VERIFIED'
  | 'PROCESSING'
  | 'READY_FOR_DISPATCH'
  | 'PARTIALLY_DISPATCHED'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED'
  | 'CLOSED'
  | 'CANCELLED'
  | 'ON_HOLD'
  | 'RETURNED';

export type PaymentStatus =
  | 'NOT_INVOICED'
  | 'INVOICE_GENERATED'
  | 'PAYMENT_PENDING'
  | 'PARTIALLY_PAID'
  | 'PAID'
  | 'OVERDUE';

export type DispatchStatus =
  | 'NOT_READY'
  | 'READY'
  | 'PARTIALLY_DISPATCHED'
  | 'DISPATCHED'
  | 'IN_TRANSIT'
  | 'DELIVERED';

// One consignment sent out for an order. An order can have several of these
// (e.g. 2 boxes shipped separately) instead of needing a brand new order per
// box - each keeps its own courier/docket/box-count and, once delivered, its
// own delivery details. The actual CN and POD FILES for a shipment live in
// the documents collection (tagged with this shipment's shipmentId), not
// here - keeping this array as metadata-only is what keeps the order
// document itself small no matter how many shipments it accumulates.
export interface ShipmentRecord {
  shipmentId: string;
  shipmentNo: number;
  courierName: string;
  docketNumber: string;
  numberOfBoxes: string;
  dispatchDate: string;
  dispatchRemarks?: string;
  // true if this shipment was sent via "Fully Dispatched" (nothing more to
  // come for this order); false if sent via "Partially Dispatched".
  isFinal: boolean;
  deliveryStatusForShipment: 'In Transit' | 'Delivered';
  deliveredDate?: string;
  receiverDesignation?: string;
  deliveryRemarks?: string;
  createdAt: string;
  createdBy: string;
  createdByName: string;
}

export type Priority = 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';

export interface OrderItem {
  itemId: string;
  orderId?: string;
  productId?: string;
  productName: string;
  category: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  taxRate?: number; // in %
  taxAmount?: number;
  totalAmount?: number;
  totalPrice?: number;
}

export interface Order {
  serialNumber?: number; // Independent sequential integer: 1, 2, 3...
  orderId: string; // e.g. ORD-2026-00001
  orderNumber: string;
  financialYear: string; // e.g. "2026-27"
  orderDate: string; // YYYY-MM-DD

  // Agent reference
  agentId: string;
  agentName: string;
  agentCode: string;

  // School reference
  schoolId: string;
  schoolName: string;
  schoolType: SchoolType;
  schoolCode?: string;
  state?: string;
  district?: string;
  schoolAddress?: string;
  principalName?: string;
  schoolContactPhone?: string;
  schoolEmail?: string;
  // The school's TAN (Tax Deduction Account Number) - optional, typed when the
  // order is created. Stored on the order only.
  schoolTan?: string;
  schoolPincode?: string;
  agentCommissionPercentage?: number;

  // Order categorisation
  orderType: string; // e.g., "GeM Direct", "GeM Bid", "Custom"
  category: string; // e.g., "ATL Lab", "Robotics Kit", "Science Kit"

  // GeM / Purchase Order details
  purchaseOrderNumber: string;
  purchaseOrderDate?: string;
  bidNumber?: string;
  contractNumber?: string;
  company?: string;
  bidSubmissionLastDate?: string;
  l1CompanyPrice?: string;
  l2CompanyPrice?: string;
  l3CompanyPrice?: string;

  // Financials
  orderValue: number;
  taxAmount: number;
  grossOrderValue: number;

  // Statuses
  status: OrderStatus;
  priority?: Priority;

  // Dispatch details
  expectedDispatchDate?: string;
  expectedDeliveryDate?: string;
  dispatchStatus: DispatchStatus;
  deliveryStatus: 'Pending' | 'In Transit' | 'Delivered' | 'Returned';
  actualDeliveryDate?: string;

  // Courier info & Logistics Documents
  courierName?: string; // "Delhivery", "India post", etc.
  docketNumber?: string; // Tracking number
  numberOfBoxes?: number | string;
  dispatchDate?: string;
  gemOrderCopyUrl?: string;
  gemOrderCopyFileName?: string;
  cnCopyUrl?: string; // Consignment Note (CN) / LR attachment
  cnCopyFileName?: string;
  podCopyUrl?: string; // Proof of Delivery (POD) attachment
  podCopyFileName?: string;
  // The fields above (courierName/docketNumber/cnCopyUrl/podCopyUrl/etc.)
  // always mirror the LATEST shipment below, so every existing screen that
  // shows "the" courier/docket for an order keeps working unchanged. This
  // list is the full history - present only once an order has used the
  // Partially/Fully Dispatched flow; absent (undefined) on every order
  // dispatched the older, single-shipment way.
  shipments?: ShipmentRecord[];

  // Invoice, E-Way Bill & Payments
  invoiceNumber?: string;
  invoiceDate?: string;
  invoiceStatus?: 'PENDING' | 'UPLOADED' | 'VERIFIED';
  gemInvoiceUrl?: string;
  gemInvoiceFileName?: string;
  ewayBillUrl?: string;
  ewayBillFileName?: string;
  companyInvoiceUrl?: string;
  companyInvoiceFileName?: string;
  paymentStatus: PaymentStatus;
  totalAmount: number;
  amountReceived: number;
  amountPending: number;
  lastPaymentDate?: string;
  expectedPaymentDate?: string;

  // Items
  items?: OrderItem[];

  // Order Quantity / Package Count
  packageQuantity?: number;
  quantity?: number;

  // Procurement & BOM link
  catalogueId?: string;
  catalogueName?: string;
  procurementStatus?: OrderProcurementStatus;
  isCustomOrder?: boolean; // Custom order flag even if catalogue name is used
  customOrderDetails?: string; // Bespoke customer modifications, component notes, custom specs

  // Metadata
  createdBy: string;
  createdByName?: string;
  updatedBy?: string;
  createdAt: string;
  updatedAt: string;

  // Notes
  internalNotes?: string;
  agentVisibleNotes?: string;
  callingStatus?: string; // Historical sheet call log note

  // Flags
  isArchived?: boolean;
  isDeleted?: boolean;
}

export interface PaymentTransaction {
  paymentId: string;
  orderId: string;
  paymentDate: string;
  amount: number;
  paymentMode: 'NEFT' | 'RTGS' | 'IMPS' | 'Cheque' | 'DD' | 'PFMS' | 'Other';
  transactionReference: string;
  bankReference?: string;
  remarks?: string;
  proofDocumentId?: string;
  createdBy: string;
  createdAt: string;
  // TDS the school deducted from this payment. `amount` above stays the CASH
  // actually received (so the ledger matches the bank); tdsAmount is what got
  // withheld on top of it, and counts as settled toward the order's value.
  // All optional - payments recorded before this existed simply lack them.
  tdsDeducted?: boolean;
  tdsPercent?: number;
  tdsAmount?: number;
  // How the TDS was entered: as a % (the amount is worked out from it) or as
  // the exact rupee amount that was deducted (the % shown is worked out from
  // that). Remembered so editing a payment never silently changes a TDS amount
  // that was typed in exactly.
  tdsInputMode?: 'percent' | 'amount';
  // Set only on the rows of a combined payment (one school payment covering
  // several orders): every row shares this id, holds ITS OWN order's share in
  // `amount`, and carries the combined total / member orders for display.
  paymentGroupId?: string;
  groupTotalAmount?: number;
  groupOrderIds?: string[];
}

// A commission payment recorded from the hidden /cb page's Commission
// Calculation flow - one record per "Mark as Paid", covering one or more
// orders for a single school and a single payee (a field partner, or Direct
// Payment to School - CommissionCalculationPage blocks mixing the two in
// one calculation, so this is never ambiguous).
export interface CommissionPayment {
  commissionPaymentId: string;
  schoolId: string;
  schoolName: string;
  orderIds: string[];
  isDirectPayment: boolean;
  agentId?: string;
  agentName?: string;
  totalOrderValue: number;
  calculatedAmount: number;
  commissionPercent: number;
  commissionAmount: number;
  // Optional because a DRAFT (see `status` below) is saved before payment
  // has actually happened, so there's genuinely no mode or date yet -
  // never defaulted to a placeholder value, which would be misleading.
  paymentMode?: 'CASH' | 'UPI' | 'ONLINE_TRANSFER' | 'NEFT';
  receivedByName?: string;
  upiId?: string;
  upiTransactionRef?: string;
  bankName?: string;
  accountNumber?: string;
  transactionRefNumber?: string;
  neftUtrNumber?: string;
  transactionUtrPfmsRef?: string;
  remarks?: string;
  paymentDate?: string;
  screenshotDataUrl?: string;
  screenshotFileName?: string;
  createdBy: string;
  createdByName?: string;
  createdAt: string;
  // Absent (or 'PAID') on every record created before this field existed,
  // and on every completed "Mark as Paid" - only ever 'DRAFT' for a
  // calculation saved before payment actually happened. Anything that
  // counts money already paid (Total Paid, the order's own CB badge) must
  // treat a DRAFT as not-yet-paid and exclude it.
  status?: 'DRAFT' | 'PAID';
}

export interface DispatchRecord {
  dispatchId: string;
  orderId: string;
  dispatchDate: string;
  dispatchMode: 'Courier' | 'India Post' | 'Transport' | 'Company Vehicle' | 'Other';
  courierName: string;
  trackingNumber: string;
  lrNumber?: string;
  numberOfBoxes?: number | string;
  dispatchFrom?: string;
  deliveryTo?: string;
  expectedDeliveryDate?: string;
  actualDeliveryDate?: string;
  dispatchRemarks?: string;
  dispatchDocumentUrl?: string;
  createdAt: string;
  // Which shipment this is, for a multi-shipment order (see Order.shipments).
  // Absent on single-shipment dispatches.
  shipmentId?: string;
}

export interface DeliveryRecord {
  deliveryId: string;
  orderId: string;
  deliveryDate: string;
  receivedBy?: string;
  receiverDesignation?: string;
  deliveryRemarks?: string;
  proofOfDeliveryUrl?: string;
  createdAt: string;
  // Which shipment this confirms delivery of, for a multi-shipment order
  // (see Order.shipments). Absent on single-shipment deliveries.
  shipmentId?: string;
}

export interface OrderDocument {
  documentId: string;
  orderId: string;
  documentType:
    | 'GeM Order Copy'
    | 'Purchase Order'
    | 'Quotation'
    | 'Invoice'
    | 'Dispatch Receipt'
    | 'LR'
    | 'Courier Receipt'
    | 'Delivery Proof'
    | 'Delivery Challan'
    | 'Payment Proof'
    | 'GeM Invoice'
    | 'E-Way Bill'
    | 'Company Tax Invoice'
    | 'Consignment Note (CN)'
    | 'Proof of Delivery (POD)'
    | 'GeM Consignee Receipt (CRAC)'
    | 'Other';
  fileName: string;
  fileUrl: string;
  fileSize?: string;
  uploadedBy: string;
  uploadedAt: string;
  visibleToAgent: boolean;
  // Links this document-history record back to the matching Quick Vault
  // tile (Documents tab / GeM Status tab) so deleting from either place
  // removes both the order's own field and this repository entry together.
  quickVaultCategory?: string;
  // Ties a CN/POD upload to one specific shipment on a multi-shipment order
  // (see Order.shipments), so each shipment's own documents can be shown
  // separately instead of only ever showing "the" CN/POD for the order.
  // Absent on documents uploaded the older, single-shipment way.
  shipmentId?: string;
  shipmentNo?: number;
}

export interface NotificationItem {
  notificationId: string;
  userId: string;
  type: 'ORDER_STATUS' | 'DISPATCH' | 'DELIVERY' | 'PAYMENT' | 'ALERT' | string;
  title: string;
  message: string;
  orderId?: string;
  isRead: boolean;
  priority?: string;
  createdAt: string;
}

export type AppNotification = NotificationItem;

export interface AuditLog {
  logId: string;
  userId: string;
  userName: string;
  userEmail?: string;
  userRole?: string;
  action: string;
  entityType: 'ORDER' | 'PAYMENT' | 'DISPATCH' | 'DOCUMENT' | 'USER' | 'AGENT' | 'SCHOOL' | string;
  entityId: string;
  previousValue?: string;
  newValue?: string;
  changes?: any;
  timestamp: string;
  ipAddress?: string;
}

// A free-text internal note manually typed against one order (e.g. a phone
// call summary, a reminder, context for a teammate) - kept in its own
// collection rather than on the Order document itself, same reason
// dispatches/deliveries/documents are separate: it can never bloat or risk
// the order's own record, and several notes can accumulate on one order
// without ever approaching Firestore's 1 MiB/document limit.
export interface OrderNote {
  noteId: string;
  orderId: string;
  text: string;
  createdBy: string;
  createdByName: string;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface ActivityLog {
  logId: string;
  userId: string;
  userName: string;
  action: string;
  entityType: 'ORDER' | 'PAYMENT' | 'DISPATCH' | 'DOCUMENT' | 'USER' | 'AGENT' | 'SCHOOL' | 'INVENTORY' | 'CATALOGUE' | 'VENDOR' | 'PURCHASE_ORDER' | 'SCHOOL_LEAD' | 'ORDER_NOTE';
  entityId: string;
  previousValue?: string;
  newValue?: string;
  timestamp: string;
  ipAddress?: string;
}

export interface OrderStatusHistoryItem {
  historyId: string;
  orderId: string;
  previousStatus: OrderStatus;
  newStatus: OrderStatus;
  changedBy: string;
  changedByName: string;
  changedAt: string;
  comment?: string;
  visibleToAgent: boolean;
}

// ----------------------------------------------------
// SCHOOL DATABASE (Sales Pipeline) - a cold-calling target list imported
// from region-wise JNV/KV contact-list PDFs, kept completely separate from
// the SCHOOLS MASTER above (which only ever holds schools that have
// actually placed an order). Nothing here is linked to Orders/Payments/
// Dispatch in any way - it's purely a CRM-style tracker for outreach.
// ----------------------------------------------------
export type SchoolLeadType = 'JNV' | 'KV';
export type LeadContactStatus = 'NOT_CONTACTED' | 'CONTACTED';
export type LeadInterestStatus = 'UNKNOWN' | 'INTERESTED' | 'NOT_INTERESTED';

export interface SchoolLead {
  leadId: string;
  schoolName: string;
  schoolType: SchoolLeadType;
  region: string; // e.g. "Guwahati", "Silchar", "Agra" - whatever the source PDF was named for
  state: string;
  district?: string;
  principalName?: string;
  contactNumber?: string;
  email?: string;
  // Manually filled in by whoever is working the pipeline - everything
  // below this line is editable from the card; everything above comes
  // from the source PDF import and is never touched by a card edit.
  contactStatus: LeadContactStatus;
  // Date (YYYY-MM-DD) the school was actually contacted - manually entered,
  // never auto-stamped, so it can be backfilled/corrected freely.
  contactedDate?: string;
  interestStatus: LeadInterestStatus;
  notes?: string;
  agentName?: string;
  // Date (YYYY-MM-DD) to follow up with this school next.
  followUpDate?: string;
  // Which Partner (if any) this lead is shared with - set only by Admin/Ops
  // via the bulk "Assign to Partner" action. The assigned partner can then
  // see this one lead (and only this one) in their own portal, and can edit
  // contactStatus/interestStatus/notes/agentName on it - nothing else.
  assignedAgentId?: string;
  assignedAgentName?: string;
  // Admin/Ops-only - never sent to, or editable by, a Partner. Kept
  // completely separate from `notes` (which the assigned partner can both
  // read and write) so Super Admin always has a private place to jot
  // something down that the partner will never see.
  internalNotes?: string;
  createdAt: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface SystemSettings {
  orderIdPrefix: string;
  currentFinancialYear: string;
  availableFinancialYears: string[];
  categories: string[];
  schoolTypes: SchoolType[];
  paymentModes: string[];
  dispatchModes: string[];
  couriers: string[];
  companies: string[];
  stickerSenderCompanies: string[];
}
