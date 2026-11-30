/**
 * DISHA PYQ — Financial Report Exporter
 * Generates verified CSV reports for accounting, auditing, and tax filings.
 */

import { OrderRecord } from "../../types/monetization";

function downloadCsv(content: string, filename: string): void {
  if (typeof window === "undefined" || !window.document) return;
  const blob = new Blob(["\uFEFF" + content], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function escapeCsv(val: any): string {
  if (val === null || val === undefined) return '""';
  const str = String(val).replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Builds CSV string for complete financial ledger
 */
export function buildFinancialLedgerCsv(orders: any[]): string {
  const headers = [
    "Order ID",
    "Invoice Number",
    "User ID",
    "Customer Name",
    "Customer Email",
    "Plan",
    "Amount (INR)",
    "Coupon Code",
    "Discount (INR)",
    "Net Paid (INR)",
    "Payment Gateway",
    "Status",
    "Gateway Order ID",
    "UTR Number",
    "Refund Status",
    "Refunded Amount (INR)",
    "Created At",
    "Paid At",
  ];

  const rows = orders.map((o) => {
    const gross = Number(o.amount) || 0;
    const discount = Number(o.discount_amount || o.discount) || 0;
    const net = Math.max(0, gross - discount);
    const refundAmt = Number(o.refunded_amount) || 0;
    const orderId = o.order_id || o.id || "";
    const email = o.user_email || o.student_email || "";
    const name = o.user_name || o.student_name || "";
    const gateway = o.payment_gateway || o.payment_method || "cashfree";
    const gwOrderId = o.cf_order_id || o.cf_payment_id || "";

    return [
      escapeCsv(orderId),
      escapeCsv(o.invoice_number || ""),
      escapeCsv(o.user_id || ""),
      escapeCsv(name),
      escapeCsv(email),
      escapeCsv(o.plan_id || ""),
      escapeCsv(gross.toFixed(2)),
      escapeCsv(o.coupon_code || ""),
      escapeCsv(discount.toFixed(2)),
      escapeCsv(net.toFixed(2)),
      escapeCsv(gateway),
      escapeCsv(o.status || "PENDING"),
      escapeCsv(gwOrderId),
      escapeCsv(o.utr_number || ""),
      escapeCsv(o.refund_status || "NONE"),
      escapeCsv(refundAmt.toFixed(2)),
      escapeCsv(o.created_at ? new Date(o.created_at).toISOString() : ""),
      escapeCsv(o.paid_at ? new Date(o.paid_at).toISOString() : ""),
    ].join(",");
  });

  return [headers.join(","), ...rows].join("\r\n");
}

export const generateFinancialLedgerCsv = buildFinancialLedgerCsv;

/**
 * 1. Export Complete Financial Ledger (Browser Download)
 */
export function exportFinancialLedgerCsv(orders: OrderRecord[]): void {
  const csv = buildFinancialLedgerCsv(orders);
  const dateStr = new Date().toISOString().split("T")[0];
  downloadCsv(csv, `Disha_PYQ_Financial_Ledger_${dateStr}.csv`);
}

/**
 * Builds CSV string for Tax / GST Reconciliation Report
 */
export function buildGstReportCsv(orders: any[]): string {
  const paid = orders.filter((o) => o.status === "PAID" || o.status === "REFUNDED");
  const headers = [
    "Period",
    "Invoice Number",
    "Order ID",
    "Customer Name",
    "Customer Email",
    "Gross Value (INR)",
    "Taxable Value (INR)",
    "CGST 9% (INR)",
    "SGST 9% (INR)",
    "Total GST 18% (INR)",
    "SAC Code",
    "Refund Adjusted (INR)",
    "Net Taxable (INR)",
  ];

  const rows = paid.map((o) => {
    const gross = Number(o.amount) || 0;
    const discount = Number(o.discount_amount || o.discount) || 0;
    const netPaid = Math.max(0, gross - discount);
    const refund = Number(o.refunded_amount) || 0;
    const netTaxable = Math.max(0, netPaid - refund);

    // 18% inclusive GST calculation: Taxable = Net / 1.18
    const taxable = netTaxable / 1.18;
    const gstTotal = netTaxable - taxable;
    const cgst = gstTotal / 2;
    const sgst = gstTotal / 2;

    const d = o.paid_at ? new Date(o.paid_at) : new Date(o.created_at || Date.now());
    const monthYear = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
    const orderId = o.order_id || o.id || "";
    const name = o.user_name || o.student_name || "";
    const email = o.user_email || o.student_email || "";

    return [
      escapeCsv(monthYear),
      escapeCsv(o.invoice_number || ""),
      escapeCsv(orderId),
      escapeCsv(name),
      escapeCsv(email),
      escapeCsv(gross.toFixed(2)),
      escapeCsv(taxable.toFixed(2)),
      escapeCsv(cgst.toFixed(2)),
      escapeCsv(sgst.toFixed(2)),
      escapeCsv(gstTotal.toFixed(2)),
      escapeCsv("998439"), // SAC code for online educational portals
      escapeCsv(refund.toFixed(2)),
      escapeCsv(netTaxable.toFixed(2)),
    ].join(",");
  });

  return [headers.join(","), ...rows].join("\r\n");
}

export const generateGstReportCsv = buildGstReportCsv;

/**
 * 2. Export Tax / GST Reconciliation Report (Browser Download)
 */
export function exportTaxSummaryCsv(orders: OrderRecord[]): void {
  const csv = buildGstReportCsv(orders);
  const dateStr = new Date().toISOString().split("T")[0];
  downloadCsv(csv, `Disha_PYQ_Tax_GST_Report_${dateStr}.csv`);
}
