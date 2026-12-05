import type { BusinessType, WidgetId } from '../types';

export interface VerticalConfig {
  id: BusinessType;
  label: string;
  shortLabel: string;
  tagline: string;
  units: string[];
  categories: string[];
  brandOrSaltLabel: string;
  variantSpecLabel: string;
  extraInvoiceFieldLabel: string;
  showBatch: boolean;
  showExpiry: boolean;
  showPrescription: boolean;
  showAlteration: boolean;
  quickQtyPresets: number[];
  defaultWidgets: WidgetId[];
}

export const VERTICAL_CONFIGS: Record<BusinessType, VerticalConfig> = {
  vegetable_market: {
    id: 'vegetable_market',
    label: 'Vegetable Market & Fresh Produce',
    shortLabel: 'Vegetable Market',
    tagline: 'Weight-based billing, daily mandi rates, perishable batch shelf-life, and spoilage logs.',
    units: ['kg', 'g', 'bunch', 'crate', 'dozen', 'pcs'],
    categories: ['Leafy Greens', 'Root Vegetables', 'Seasonal Fruits', 'Herbs & Spices', 'Exotic Produce'],
    brandOrSaltLabel: 'Farm Origin / Grade',
    variantSpecLabel: 'Crate / Shelf Life',
    extraInvoiceFieldLabel: 'Weighing Scale / Crate Ref',
    showBatch: true,
    showExpiry: true,
    showPrescription: false,
    showAlteration: false,
    quickQtyPresets: [0.25, 0.5, 1, 2, 5],
    defaultWidgets: ['kpi_revenue', 'low_stock_alerts', 'expiry_watch', 'category_sales', 'recent_invoices', 'top_receivables'],
  },
  medical_shop: {
    id: 'medical_shop',
    label: 'Medical Shop & Pharmacy',
    shortLabel: 'Medical Shop',
    tagline: 'Batch and expiry tracking, salt composition lookup, Schedule H flags, and Rx references.',
    units: ['strip', 'tab', 'bottle', 'vial', 'tube', 'box'],
    categories: ['Tablets & Capsules', 'Syrups & Liquids', 'Injectables', 'Surgical & First Aid', 'OTC & Wellness'],
    brandOrSaltLabel: 'Salt / Composition',
    variantSpecLabel: 'Schedule / Rack No.',
    extraInvoiceFieldLabel: 'Doctor / Prescription Ref',
    showBatch: true,
    showExpiry: true,
    showPrescription: true,
    showAlteration: false,
    quickQtyPresets: [1, 2, 5, 10],
    defaultWidgets: ['kpi_revenue', 'expiry_watch', 'low_stock_alerts', 'gst_liability', 'category_sales', 'recent_invoices'],
  },
  hardware_store: {
    id: 'hardware_store',
    label: 'Hardware & Building Supplies',
    shortLabel: 'Hardware Store',
    tagline: 'Gauge & dimension specs, SqFt/Meter/Box unit pricing, contractor ledgers, and high-GST HSN.',
    units: ['pcs', 'box', 'm', 'sqft', 'kg', 'set'],
    categories: ['Plumbing & Pipes', 'Fasteners & Bolts', 'Paints & Coatings', 'Electricals', 'Power Tools'],
    brandOrSaltLabel: 'Brand / Material Grade',
    variantSpecLabel: 'Gauge / Dimensions',
    extraInvoiceFieldLabel: 'Site / Contractor Reference',
    showBatch: true,
    showExpiry: false,
    showPrescription: false,
    showAlteration: false,
    quickQtyPresets: [1, 5, 10, 25, 50],
    defaultWidgets: ['kpi_revenue', 'low_stock_alerts', 'top_receivables', 'gst_liability', 'category_sales', 'recent_invoices'],
  },
  clothing_boutique: {
    id: 'clothing_boutique',
    label: 'Clothing Boutique & Apparel',
    shortLabel: 'Clothing Boutique',
    tagline: 'Size & color variants, fabric/season tags, tailoring & alteration notes, and GST slab billing.',
    units: ['pcs', 'set', 'pair', 'm'],
    categories: ['Ethnic & Festive', 'Casual & Denim', 'Formal Wear', 'Footwear & Bags', 'Accessories'],
    brandOrSaltLabel: 'Fabric / Collection',
    variantSpecLabel: 'Size · Color Variant',
    extraInvoiceFieldLabel: 'Tailoring / Alteration Note',
    showBatch: false,
    showExpiry: false,
    showPrescription: false,
    showAlteration: true,
    quickQtyPresets: [1, 2, 3, 5],
    defaultWidgets: ['kpi_revenue', 'category_sales', 'low_stock_alerts', 'gst_liability', 'recent_invoices', 'top_receivables'],
  },
};
