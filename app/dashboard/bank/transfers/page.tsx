import { requirePermission } from "@/lib/access";
import { moduleEnabled } from "@/lib/business-modules";
import { TransferWorkspace, type TransferAccount, type TransferRow } from "./workspace";
import "../bank.css";
import "./transfers.css";

export default async function FundTransfersPage() {
  const { supabase, profile, business } = await requirePermission("cash", "bank");
  if (!["admin", "super_admin"].includes(profile.role) || !moduleEnabled("cash", business.enabledModules)) {
    return <section className="panel" style={{padding:24}}>Fund Transfers require administrator access to both Cash and Bank Management.</section>;
  }
  const [cash, banks, assignments, centers, history] = await Promise.all([
    supabase.from("cash_accounts").select("id,kind,name,center_id").eq("organization_id",profile.organization_id).in("kind",["admin_main","center"]),
    supabase.from("bank_accounts").select("id,account_number,account_name,is_active,payment_banks(name)").eq("organization_id",profile.organization_id),
    supabase.from("user_center_access").select("center_id").eq("user_id",profile.id),
    supabase.from("centers").select("id").eq("organization_id",profile.organization_id).eq("is_active",true),
    supabase.from("fund_transfers").select("id,from_type,from_cash_id,from_bank_id,to_type,to_cash_id,to_bank_id,amount,reference,description,created_at,reversal_of").eq("organization_id",profile.organization_id).order("created_at",{ascending:false}).order("id",{ascending:false}).limit(100),
  ]);
  const failure=cash.error??banks.error??assignments.error??centers.error??history.error;
  if(failure) throw new Error(failure.message);
  const assigned=new Set((assignments.data??[]).map(x=>x.center_id));
  const active=new Set((centers.data??[]).map(x=>x.id));
  const accounts:TransferAccount[] = await Promise.all([
    ...(cash.data??[]).filter(a=>a.kind==="admin_main"||(a.center_id && (profile.role==="super_admin"||assigned.has(a.center_id)))).map(a=>({id:a.id,type:"cash" as const,name:a.name,active:a.kind==="admin_main"||active.has(a.center_id)})),
    ...(banks.data??[]).map(a=>{
      const bank=Array.isArray(a.payment_banks)?a.payment_banks[0]:a.payment_banks;
      return {id:a.id,type:"bank" as const,name:[bank?.name,a.account_name,a.account_number].filter(Boolean).join(" · "),active:a.is_active};
    })
  ].map(async a=>{
    const {data,error}=a.type==="cash"?await supabase.rpc("cash_account_balance",{p_account:a.id}):await supabase.rpc("bank_book_balance",{p_bank_account:a.id});
    if(error) throw new Error(error.message);
    return {...a,balance:Number(data)};
  }));
  // Include reversal status even when the related reversal falls outside the 100 newest rows.
  const ids=(history.data??[]).map(x=>x.id);
  const reversals=ids.length?await supabase.from("fund_transfers").select("reversal_of").in("reversal_of",ids):{data:[],error:null};
  if(reversals.error) throw new Error(reversals.error.message);
  return <TransferWorkspace accounts={accounts} rows={(history.data??[]) as TransferRow[]} reversedIds={(reversals.data??[]).map(x=>x.reversal_of).filter(Boolean) as string[]}/>;
}
