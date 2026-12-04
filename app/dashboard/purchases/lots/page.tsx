import {redirect} from "next/navigation";
import {requirePermission} from "@/lib/access";
import {LotReceiptsPageContent} from "@/components/lot-receipt-list-page";
export default async function LotReceiptsPage({searchParams}:{searchParams:Promise<{search?:string|string[];page?:string|string[]}>}){
 const {profile,business}=await requirePermission("purchases","purchases");
 if(profile.permissions.includes("stock")&&business.enabledModules.includes("inventory")){
  const params=await searchParams,q=new URLSearchParams();
  for(const key of ["search","page"] as const){const value=params[key];if(typeof value==="string")q.set(key,value);else if(value?.[0])q.set(key,value[0]);}
  redirect("/dashboard/stock/lots/receipts"+(q.size?"?"+q.toString():""));
 }
 // Preserve existing purchase-only users' access without granting inventory access.
 return <LotReceiptsPageContent searchParams={searchParams} baseHref="/dashboard/purchases/lots"/>;
}
