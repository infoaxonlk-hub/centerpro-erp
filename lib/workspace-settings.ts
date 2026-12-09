export const businessTypes=[["general","General Business"],["rice_mill","Rice Mill"],["retail","Retail & Wholesale"],["agro_services","Agricultural Services"],["water_treatment","Water Treatment"]] as const;
export type WorkspaceSettings={
 businessType:typeof businessTypes[number][0];
 interfaceMode:"simple"|"standard";
 navigation:"cards"|"apps"|"list";
 theme:"light"|"dark"|"system";
 background:"default"|"violet"|"ocean"|"sunset";
 stockView:"cards"|"table"|"chart"|"fsn";
 allowCustomization:boolean;
};
export const defaultWorkspace:WorkspaceSettings={businessType:"general",interfaceMode:"standard",navigation:"cards",theme:"system",background:"default",stockView:"cards",allowCustomization:true};
export const newWorkspace:WorkspaceSettings={...defaultWorkspace,interfaceMode:"simple",navigation:"apps",theme:"light"};
type QuickAction={label:string;href:string;permission:string;icon:string};
const buy={label:"Purchases",href:"/dashboard/purchases/new",permission:"purchases",icon:"purchase"};
const sell={label:"New Sale",href:"/dashboard/sales/new",permission:"sales",icon:"sale"};
const stock={label:"View Stock",href:"/dashboard/stock",permission:"stock",icon:"stock"};
const expenses={label:"Expenses",href:"/dashboard/expenses",permission:"cash",icon:"cash"};
const profit={label:"Profit & Loss",href:"/dashboard/payment-reports/profit-loss",permission:"payment_reports",icon:"report"};
const receivables={label:"Customer Balances",href:"/dashboard/sales/receivables",permission:"sales",icon:"receipt"};
const generic=[sell,buy,stock,expenses,receivables,profit];
export const quickActions:Record<WorkspaceSettings["businessType"],QuickAction[]>={
 general:generic,
 rice_mill:[{...buy,label:"Buy Paddy"},{label:"Dry Paddy",href:"/dashboard/manufacturing/orders/new?process=drying",permission:"manufacturing",icon:"sun"},{label:"Mill Paddy",href:"/dashboard/manufacturing/orders/new?process=milling",permission:"manufacturing",icon:"mill"},{...sell,label:"Sell Rice"},stock,expenses,receivables,profit],
 retail:generic,
 agro_services:[{label:"New Service Bill",href:"/dashboard/farm-services/new",permission:"farm_services",icon:"receipt"},{label:"Service Orders",href:"/dashboard/farm-services",permission:"farm_services",icon:"mill"},{label:"Customer Accounts",href:"/dashboard/farm-services/accounts",permission:"farm_services",icon:"receipt"},{label:"Seasons",href:"/dashboard/farm-services/seasons",permission:"farm_services",icon:"sun"},expenses,profit],
 // Until the dedicated module is integrated, use existing, verified ERP routes.
 water_treatment:generic,
};
export function workspacePreferenceKey(scope:string,settings:WorkspaceSettings|null|undefined,key:string){
 return settings?"centerpro-workspace:"+scope+":"+JSON.stringify(settings)+":"+key:"centerpro-"+key;
}
