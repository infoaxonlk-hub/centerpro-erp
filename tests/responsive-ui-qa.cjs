const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const responsiveCss = read("app/responsive-lists.css");
assert(responsiveCss.includes("@media screen and (max-width: 760px)"), "Missing mobile table-card breakpoint");
assert(responsiveCss.includes(".cp-responsive-table tbody td::before"), "Missing field-label rendering");
assert(responsiveCss.includes("content: attr(data-label)"), "Mobile cards must expose each column label");
assert(responsiveCss.includes("min-height: 44px"), "Mobile action controls need touch-friendly height");
assert(responsiveCss.includes("@media screen and (max-width: 420px)"), "Missing narrow-phone breakpoint");
assert(responsiveCss.includes("@media print"), "Responsive list styles must preserve print layout");

const screens = [
  ["app/dashboard/purchases/page.tsx", ["purchase-list-table cp-responsive-table", 'data-label="PO"', 'data-label="Total"']],
  ["app/dashboard/sales/sales-manager.tsx", ["cp-responsive-table", 'data-label="Sale / invoice"', 'data-label="Amount"']],
  ["app/dashboard/manufacturing/workspace.tsx", ["manufacturing-table-wrap cp-responsive-table", 'data-label="Order"', 'data-label="Status"']],
  ["app/dashboard/bill-requests/queue.tsx", ["cp-responsive-table", 'data-label="Reason"', 'data-label="Action"']],
  ["app/dashboard/payment-reports/cheque-manager.tsx", ["cheque-table cp-responsive-table", 'data-label="Cheque date"', 'data-label="Update status"']],
  ["app/dashboard/payment-reports/payment-reports.tsx", ["report-table cp-responsive-table", 'data-label="PO number"', 'data-label="Amount"']],
  ["app/dashboard/payment-reports/split-report.tsx", ["report-table cp-responsive-table", 'data-label="PO"', 'data-label="Amount"']],
  ["app/dashboard/bank/statement/page.tsx", ["bank-scroll cp-responsive-table", 'data-label="Date & time"', 'data-label="Running balance (LKR)"']],
  ["app/dashboard/cash/ledger/page.tsx", ["cash-gl-scroll cp-responsive-table", 'data-label="Description"', 'data-label="Running balance (LKR)"']],
  ["app/dashboard/expenses/expense-manager.tsx", ["table-panel cp-responsive-table", 'data-label="Payee"', 'data-label="Amount"']],
  ["app/dashboard/returns/queue.tsx", ["table-panel cp-responsive-table", 'data-label="Return quantity"', 'data-label="Credit value"']],
  ["components/product-catalog.tsx", ["table-panel cp-responsive-table", 'data-label="Product"', 'data-label="Details"']],
  ["app/dashboard/masters/masters-manager.tsx", ["master-product-table cp-responsive-table", 'data-label="Product"', 'data-label="Quality / Grade"', 'data-label="Actions"', 'data-label="Description"']],
  ["components/party-directory.tsx", ["cp-responsive-table", 'data-label="Outstanding"', 'data-label="Profile"']],
];

for (const [file, expected] of screens) {
  const source = read(file);
  for (const token of expected) {
    assert(source.includes(token), file + " is missing responsive marker: " + token);
  }
}

const mastersCss = read("app/masters.css");
assert(mastersCss.includes(".segmented>:is(button,a)"), "Products, Categories and Suppliers tabs must share mobile sizing");
assert(mastersCss.includes(".segmented>:is(button,a).selected"), "Selected master tab styling must apply to links and buttons");

const layout = read("app/layout.tsx");
assert(layout.includes('import "./responsive-lists.css";'), "Global responsive list stylesheet is not loaded");

console.log("Responsive UI static QA passed: shared breakpoints, touch targets and 13 key list/report screens.");

const masterStyles = read("app/masters.css");
const masterManager = read("app/dashboard/masters/masters-manager.tsx");
assert(masterManager.includes('className="segmented master-tabs"'), "Master tabs must use the equal-width layout");
assert(masterStyles.includes("grid-template-columns: repeat(3, minmax(0, 1fr))"), "Master tabs must use three equal, shrinkable columns");
assert(masterStyles.includes("text-overflow: ellipsis"), "Long tab labels must not overflow the mobile tab bar");

const creditStyles = read("app/credit-ledger.css");
const creditLedger = read("components/credit-ledger.tsx");
assert(creditLedger.includes('className="credit-select-filter"'), "Customer receivables order/customer filters need a dedicated mobile control class");
assert(creditStyles.includes(".credit-select-filter{"), "Credit select filters must stack on mobile");
assert(creditStyles.includes(".credit-select-filter select{"), "Credit select controls need a dedicated responsive style");
assert(creditStyles.includes("min-height:44px") && creditStyles.includes("width:100%"), "Credit select controls must be full-width and touch-friendly");
assert(creditStyles.includes("font-size:16px"), "Credit select controls must use readable mobile text");
assert(creditStyles.includes("@media(max-width:360px)"), "Credit summary cards must stack on narrow phones");
assert(creditStyles.includes("overflow-wrap:anywhere"), "Credit payment actions must not overflow narrow cards");

const stockView = read("app/dashboard/stock/stock-view.tsx");
const stockCards = read("app/dashboard/stock/stock-cards.css");
assert(stockView.includes('className="stock-description"'), "Stock page description must be collapsible");
assert(!stockView.includes("stock-scrap-heading-actions"), "Stock explorer heading action buttons should stay removed");
assert(stockView.includes("Lot / Batch view"), "Lot view must be available as a filter");
assert(stockView.includes("lotNumber}`"), "Global stock search must include lot numbers");
assert(stockView.includes("lotNumberMatchesSearch"), "A lot-number search should show matching lot balances");
assert(!stockView.includes("stock-metrics"), "Stock summary metric cards should be removed");
assert(!stockView.includes("stock-lot-filter-panel"), "Separate lot filter panel should be removed");
assert(stockCards.includes(".stock-description summary"), "Collapsible stock description needs visible toggle styling");
assert(stockCards.includes(".stock-filter-panel .stock-filters"), "Lot view filter must use the existing responsive filter grid");

assert(stockView.includes('className="stock-view-actions"'), "Stock view selector must use a separate icon button group");
assert(stockView.includes('LayoutGrid') && stockView.includes('Table') && stockView.includes('BarChart3') && stockView.includes('Activity'), "Stock view buttons need meaningful icons for cards, table, graph and FSN");
assert(stockView.includes('title={option.label}') && stockView.includes('aria-label={option.label}'), "Stock view icon buttons need accessible names and tooltips");
assert(stockView.includes('aria-pressed={view===option.value}'), "Selected stock view must be exposed accessibly");
assert(!stockView.includes("stock-view-menu"), "Text dropdown stock view menu should be removed");
assert(!stockView.includes('className="stock-view-picker"'), "Inline stock view dropdown should be removed");
assert(stockCards.includes(".stock-view-icon-button"), "Stock view icon buttons need their own styling");
assert(stockCards.includes(".stock-view-icon-button.selected"), "Selected stock view icon needs a visible active state");

const stockChart = read("app/dashboard/stock/stock-chart.css");
const responsiveLayout = read("app/responsive-layout.css");
assert(stockView.includes('className="fsn-table-scroll cp-responsive-table"'), "FSN stock table must use responsive mobile cards");
for (const label of ['data-label="Center"','data-label="Product"','data-label="Quality"','data-label="Movement class"','data-label="Sale orders"','data-label="Net sold"','data-label="On hand"','data-label="Last sale"']) {
  assert(stockView.includes(label), "FSN mobile card is missing "+label);
}
assert(stockCards.includes(".stock-explorer .fsn-heading{grid-template-columns:minmax(0,1fr)"), "FSN filters must stack into one mobile column");
assert(stockCards.includes(".stock-explorer .fsn-heading :is(input,select)"), "FSN date and period controls must have mobile sizing");
assert(responsiveLayout.includes(".app-shell .page-content .page-heading>div:first-child>p"), "Common page descriptions need compact mobile typography");
assert(stockChart.includes(".stock-transfer-form-heading>div>p"), "Stock transfer helper descriptions need compact mobile typography");

const profitLoss = read("app/dashboard/payment-reports/profit-loss/page.tsx");
const profitLossCss = read("app/dashboard/payment-reports/profit-loss/profit-loss.css");
assert(profitLoss.includes("pnl-filter-card"), "Profit & Loss filters need a dedicated responsive card");
assert(profitLoss.includes('className="pnl-filter-grid"'), "Profit & Loss form fields need a dedicated grid");
assert(profitLoss.includes("pnl-results-card"), "Profit & Loss summary needs a structured result card");
assert(profitLoss.includes("pnl-net-row"), "Profit & Loss net operating profit row must use its semantic highlight class");
assert(profitLossCss.includes(".pnl-filter-grid{"), "Profit & Loss filter grid styling is missing");
assert(profitLossCss.includes("@media(max-width:760px)"), "Profit & Loss form needs a mobile breakpoint");
assert(profitLossCss.includes("grid-template-columns:minmax(0,1fr)"), "Profit & Loss fields must stack on phones");
assert(profitLossCss.includes(".pnl-statement-table .pnl-net-row"), "Net operating profit statement row needs highlighted styling");

assert(responsiveLayout.includes(".app-shell .topbar-actions .notification-bell .bell-button"), "Mobile notification control needs a compact header size");
assert(responsiveLayout.includes("#appearance-settings-slot .appearance-icon-button"), "Mobile appearance settings control needs a compact header size");
assert(responsiveLayout.includes("width:38px") && responsiveLayout.includes("height:38px"), "Header icon controls must be 38px on mobile");
assert(responsiveLayout.includes("width:18px") && responsiveLayout.includes("height:18px"), "Header SVG icons must be 18px on mobile");

const appShell = read("components/app-shell.tsx");
const actionSubmit = read("components/action-submit.tsx");
assert(appShell.includes('className="ghost topbar-business-link"') && appShell.includes("<Building2"), "Businesses header action needs a meaningful building icon");
assert(appShell.includes('className="ghost topbar-signout"') && appShell.includes("<LogOut"), "Sign out header action needs a meaningful logout icon");
assert(actionSubmit.includes("icon?:ReactNode") && actionSubmit.includes("{!pending&&icon}"), "ActionSubmit must render optional icons without changing pending state");
assert(responsiveLayout.includes(".topbar-business-link") && responsiveLayout.includes(".topbar-signout"), "Text header actions need compact mobile spacing");

assert(appShell.includes('aria-label="Businesses"') && appShell.includes('title="Businesses"'), "Icon-only Businesses control must retain an accessible name and tooltip");
assert(appShell.includes('ariaLabel="Sign out"') && appShell.includes('title="Sign out"'), "Icon-only Sign out control must retain an accessible name and tooltip");
assert(responsiveLayout.includes(".topbar-actions .topbar-action-label") && responsiveLayout.includes(".action-submit-label"), "Mobile header action labels must be visually hidden while remaining accessible");
assert(responsiveLayout.includes("flex:0 0 38px") && responsiveLayout.includes("max-width:38px"), "Mobile Businesses and Sign out controls must be fixed-width icon buttons");
assert(responsiveLayout.includes("text-overflow:ellipsis"), "Long user names must stay on one line in the mobile header");

// Quantity entry regression must run in the existing responsive UI CI job.
require('./purchase-pos-044.cjs');

require('./pos-cart-responsive.cjs');
