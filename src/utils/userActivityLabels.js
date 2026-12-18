const activityPageLabels = {
  dashboard: "Dashboard",
  receiving: "Receiving",
  "yard-documents": "Yard Documents",
  "check-in": "Check In",
  today: "Today's Check-Ins",
  search: "Search PO",
  trace: "PO / Order Lookup",
  "yard-team-board": "Yard Team Board",
  "yard-tasks": "Yard Tasks",
  "yard-map": "Yard Map",
  dispatch: "Dispatch Hub",
  "dispatch-trucks": "Dispatch Trucks",
  south: "Fulfillment",
  "south-overview": "South Pickups",
  "supplier-runs-add": "Add South Pickup",
  "supplier-runs-dispatch": "South Needs Dispatch",
  "supplier-runs-check": "POs to Pick Up",
  "supplier-runs-calendar": "South Calendar",
  "supplier-runs-history": "South History",
  "their-truck-overview": "Their Truck Overview",
  "their-truck-pos": "Add Their Truck PO",
  "their-truck-calendar": "Their Truck Calendar",
  "their-truck-history": "Their Truck History",
  "south-calendar": "South Only Calendar",
  "po-calendar": "All PO Calendar",
  deliveries: "Deliveries",
  "deliveries-add": "Add Delivery",
  "deliveries-dispatch": "Delivery Needs Dispatch",
  "deliveries-route-planner": "Delivery Route Planner",
  "deliveries-calendar": "Delivery Calendar",
  "deliveries-queued-upcoming": "Queued Upcoming Deliveries",
  "deliveries-queue": "To Be Delivered",
  "deliveries-history": "Delivery History",
  "order-flow": "Create Orders",
  "order-builds": "Open Orders",
  sales: "Sales",
  "quote-requests": "Quotes",
  "sales-orders": "Sales Orders",
  "customers-add": "Add Customer",
  "customers-view": "View Customers",
  "sales-tools": "Sales Tools",
  "sales-converter": "Sales Converter",
  documents: "Documents",
  "stocking-handbook": "Stocking Handbook",
  inventory: "Inventory",
  "trex-price-book": "Trex Price Book",
  "timbertech-price-book": "TimberTech Price Book",
  "woodgrain-price-book": "Woodgrain Price Book",
  accounting: "Accounting",
  "accounting-expenses": "Expenses",
  "accounting-customers": "Customer Statements",
  "customer-payment-links": "Payment Links",
  admin: "Admin",
  "user-admin": "User Access",
  "employee-records": "Employee Records",
  "email-list": "Email List",
  "delivery-settings": "Delivery Settings",
  "route-areas": "Route Areas",
  "twilio-settings": "Twilio Messaging",
  "vendor-settings": "Vendor Settings",
  "sales-report": "Sales Pulse",
  bouncie: "Fleet Tracking",
  "supplier-chat": "Supplier Pricing Chat",
};

export function getActivityPageLabel(pageId) {
  const normalizedPageId = String(pageId || "").trim();

  if (!normalizedPageId) {
    return "App";
  }

  return (
    activityPageLabels[normalizedPageId] ||
    normalizedPageId
      .split("-")
      .filter(Boolean)
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  );
}
