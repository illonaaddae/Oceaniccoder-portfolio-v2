/**
 * Answer options for the project brief. Each enquiry stores the exact string
 * picked and the dashboard shows it as stored, so changing an option here only
 * affects new briefs.
 */

export const PROJECT_TYPES = [
  "Portfolio Website",
  "E-Commerce Store",
  "Web Application",
  "Mobile App",
  "Landing Page",
  "Dashboard / Admin Panel",
  "API / Backend",
  "Other",
] as const;

export const TIMELINES = [
  "Less than 2 weeks",
  "2-4 weeks",
  "1-2 months",
  "2-3 months",
  "3+ months",
  "Flexible",
] as const;

/** Starts at GHS 5,000: no web build costs less. Dollar hints use about GHS 15 to $1. */
export const BUDGET_RANGES = [
  "GHS 5,000 - 10,000 (~$330 - $670)",
  "GHS 10,000 - 20,000 (~$670 - $1,300)",
  "GHS 20,000 - 40,000 (~$1,300 - $2,700)",
  "GHS 40,000 - 80,000 (~$2,700 - $5,300)",
  "GHS 80,000+ (~$5,300+)",
  "Not sure yet",
] as const;

export const CONTACT_METHODS = ["Email", "Phone", "WhatsApp"] as const;

export const FEATURES_BY_TYPE: Record<string, readonly string[]> = {
  "Portfolio Website": [
    "Animations",
    "SEO Optimisation",
    "Blog / CMS",
    "Contact Form",
    "Mobile Responsive",
    "Dark Mode",
    "Gallery / Portfolio Grid",
    "Testimonials Section",
  ],
  "E-Commerce Store": [
    "Payment Integration",
    "User Authentication",
    "Product Catalogue",
    "Shopping Cart",
    "Order Management",
    "Admin Dashboard",
    "Email Notifications",
    "Mobile Responsive",
    "SEO Optimisation",
    "Inventory Tracking",
  ],
  "Web Application": [
    "User Authentication",
    "Admin Dashboard",
    "Real-time Updates",
    "API Integration",
    "Email Notifications",
    "Payment Integration",
    "Role-Based Access",
    "Data Export",
    "Mobile Responsive",
    "Notifications / Alerts",
  ],
  "Mobile App": [
    "User Authentication",
    "Push Notifications",
    "Payment Integration",
    "Offline Support",
    "Real-time Updates",
    "Camera / Media Access",
    "Maps / Location",
    "API Integration",
    "Dark Mode",
    "In-App Messaging",
  ],
  "Landing Page": [
    "Animations",
    "SEO Optimisation",
    "Mobile Responsive",
    "Contact Form",
    "Email Notifications",
    "A/B Testing",
    "Analytics Integration",
    "Live Chat Widget",
  ],
  "Dashboard / Admin Panel": [
    "User Authentication",
    "Role-Based Access",
    "Real-time Updates",
    "Data Visualisation / Charts",
    "Admin Dashboard",
    "Email Notifications",
    "Data Export",
    "API Integration",
    "Audit Logs",
    "Mobile Responsive",
  ],
  "API / Backend": [
    "User Authentication",
    "Role-Based Access",
    "Real-time Updates",
    "Email Notifications",
    "Webhooks",
    "Rate Limiting",
    "API Documentation",
    "Database Design",
    "File Uploads",
    "Third-party Integrations",
  ],
  Other: [
    "User Authentication",
    "Payment Integration",
    "Admin Dashboard",
    "Blog / CMS",
    "API Integration",
    "Animations",
    "SEO Optimisation",
    "Email Notifications",
    "Real-time Updates",
    "Mobile Responsive",
  ],
};

/** Namecheap registration prices, billed yearly (as the live form shows them). */
export const DOMAIN_EXTENSIONS = [
  { ext: ".com", price: "$16/yr" },
  { ext: ".net", price: "$18/yr" },
  { ext: ".org", price: "$19/yr" },
  { ext: ".dev", price: "$22/yr" },
  { ext: ".io", price: "$45/yr" },
] as const;
