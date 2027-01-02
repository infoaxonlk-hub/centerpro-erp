import {creditBanks} from "@/lib/credit-data";
import { requirePermission } from "@/lib/access";
import { ChequeManager } from "../cheque-manager";
import { colomboDate, type ChequeRow } from "@/lib/cheque-register";

const one = <T,>(value: T | T[] | null) => Array.isArray(value) ? value[0] : value;
const centerLabel = (center?: { code: string; name: string } | null) =>
  center ? [center.code, center.name].filter(Boolean).join(" · ") : "—";

async function allRows<T>(load: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: { message: string } | null;
}>) {
  const rows: T[] = [];
  const size = 500;
  for (let offset = 0; ; offset += size) {
    const { data, error } = await load(offset, offset + size - 1);
    if (error) throw new Error("Cheque records could not be loaded: " + error.message);
    rows.push(...(data ?? []));
    if (!data || data.length < size) return rows;
  }
}

export default async function ChequesPage() {
  const { supabase: s, profile, business } = await requirePermission("payment_reports");
  const org = profile.organization_id;
  const salesAllowed = profile.permissions.includes("sales") && business.enabledModules.includes("sales");
  const farmAllowed = profile.permissions.includes("farm_services") && business.enabledModules.includes("farm_services");
  const expensesAllowed = profile.permissions.includes("cash") && business.enabledModules.includes("expenses");

  // Respect the source tables' existing RLS and the current tenant. No service-role reads.
  const [purchases, sales, expenses, banks,organization] = await Promise.all([
    allRows((from, to) => s.from("payments")
      .select("id,amount,cheque_stage,cheque_account,cheque_action_date,cheque_drawer,bank_account_id,cheque_number,cheque_date,cheque_status,cheque_notes,created_at,centers(name,code),purchase_orders(id,po_number,status,suppliers(name)),bank_accounts(account_number,payment_banks(name))")
      .eq("organization_id", org).eq("method", "cheque")
      .order("cheque_date").order("id").range(from, to)),
    allRows((from, to) => s.from("sales_payments")
      .select("id,amount,cheque_stage,cheque_account,cheque_action_date,cheque_drawer,bank_account_id,cheque_number,cheque_date,cheque_notes,created_at,bank_name,account_number,sales_orders!inner(id,organization_id,sale_number,customer_name,order_source,status,centers(code,name))")
      .eq("sales_orders.organization_id", org).eq("method", "cheque")
      .order("cheque_date").order("id").range(from, to)),
    allRows((from, to) => s.from("expenses")
      .select("id,amount,cheque_stage,cheque_account,cheque_action_date,cheque_drawer,bank_account_id,cheque_number,cheque_date,cheque_notes,created_at,payee,reference,centers(code,name),bank_accounts(account_number,payment_banks(name))")
      .eq("organization_id", org).eq("method", "cheque")
      .order("cheque_date").order("id").range(from, to)),
    creditBanks(s),
    s.from("organizations").select("cheque_reminder_days").eq("id", org).single(),
  ]);
  if (organization.error) throw new Error("Cheque settings could not be loaded");

  const rows: ChequeRow[] = [
    ...purchases.map(x => {
      const center = one(x.centers), po = one(x.purchase_orders);
      const supplier = po ? one(po.suppliers) : null, account = one(x.bank_accounts);
      const bank = account ? one(account.payment_banks) : null;
      return {
        id: x.id, source: "purchase" as const, enteredAt: x.created_at,
        chequeDate: x.cheque_date ?? "", chequeNumber: x.cheque_number ?? "—",
        document: po?.po_number ?? "—", documentHref: po?.id ? "/dashboard/purchases/" + po.id : undefined,
        center: centerLabel(center), party: supplier?.name ?? "—",
        bank: bank?.name ?? "—", account: account?.account_number ?? "—",
        accountId:x.cheque_account??x.bank_account_id,actionDay:x.cheque_action_date,drawer:x.cheque_drawer,amount: Number(x.amount), status: po?.status === "cancelled" ? "voided_source" : x.cheque_stage ?? "unverified", legacy: x.cheque_stage ? undefined : x.cheque_status,
        notes: x.cheque_notes ?? "",
      };
    }),
    ...sales.map(x => {
      const sale = one(x.sales_orders), center = sale ? one(sale.centers) : null;
      return {
        id: x.id, source: "sale" as const, enteredAt: x.created_at,
        chequeDate: x.cheque_date ?? "", chequeNumber: x.cheque_number ?? "—",
        document: sale?.sale_number ?? "—",
        documentHref: sale?.id ? (sale.order_source === "farm_services" ? "/dashboard/farm-services/" : "/dashboard/sales/") + sale.id : undefined,
        center: centerLabel(center), party: sale?.customer_name ?? "—",
        bank: x.bank_name ?? "—", account: x.account_number ?? "—",
        accountId:x.cheque_account??x.bank_account_id,actionDay:x.cheque_action_date,drawer:x.cheque_drawer,amount: Number(x.amount), status: sale?.status === "cancelled" ? "voided_source" : x.cheque_stage ?? "unverified", farm:sale?.order_source==="farm_services",notes:x.cheque_notes??"",
      };
    }),
    ...expenses.map(x => {
      const center = one(x.centers), account = one(x.bank_accounts);
      const bank = account ? one(account.payment_banks) : null;
      return {
        id: x.id, source: "expense" as const, enteredAt: x.created_at,
        chequeDate: x.cheque_date ?? "", chequeNumber: x.cheque_number ?? "—",
        document: x.reference ?? "Expense", center: centerLabel(center), party: x.payee ?? "—",
        bank: bank?.name ?? "—", account: account?.account_number ?? "—",
        accountId:x.cheque_account??x.bank_account_id,actionDay:x.cheque_action_date,drawer:x.cheque_drawer,amount: Number(x.amount), status: x.cheque_stage ?? "unverified", notes:x.cheque_notes??"",
      };
    }),
  ];

  return <ChequeManager initialRows={rows} banks={banks} today={colomboDate()} reminderDays={organization.data?.cheque_reminder_days ?? 3}
    isAdmin={["super_admin", "admin"].includes(profile.role)}
    salesAccess={salesAllowed} farmAccess={farmAllowed} expensesAccess={expensesAllowed}/>;
}
