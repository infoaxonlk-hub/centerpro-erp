import {redirect} from "next/navigation";
import {requirePermission} from "@/lib/access";
import {LotReceiptsPageContent} from "@/components/lot-receipt-list-page";
export default async function InventoryReceiptsPage({searchParams}:{searchParams:Promise<{search?:string|string[];page?:string|string[]}>}){
 const {profile,business}=await requirePermission("stock","inventory");
 if(!profile.permissions.includes("purchases")||!business.enabledModules.includes("purchases"))redirect("/dashboard/stock/lots");
 return <LotReceiptsPageContent searchParams={searchParams} baseHref="/dashboard/stock/lots/receipts"/>;
}
