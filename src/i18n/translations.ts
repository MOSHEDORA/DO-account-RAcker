import type { LanguageCode } from '../types';

export interface LanguageOption {
  code: LanguageCode;
  label: string;
  nativeLabel: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LANGUAGES: LanguageOption[] = [
  { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
  { code: 'hi', label: 'Hindi', nativeLabel: 'हिन्दी', dir: 'ltr' },
  { code: 'es', label: 'Spanish', nativeLabel: 'Español', dir: 'ltr' },
  { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ்', dir: 'ltr' },
  { code: 'ar', label: 'Arabic', nativeLabel: 'العربية', dir: 'rtl' },
];

type TranslationKeys = {
  navDashboard: string;
  navPos: string;
  navStock: string;
  navCustomers: string;
  navAccounts: string;
  navGst: string;
  navReports: string;
  navAdmin: string;
  newInvoice: string;
  offlineMode: string;
  syncedCloud: string;
  pendingSync: string;
  installApp: string;
  signInTitle: string;
  signInSubtitle: string;
  signInGoogle: string;
  createStoreTitle: string;
  selectBusinessType: string;
  storeName: string;
  gstinLabel: string;
  createStoreBtn: string;
  seedSampleData: string;
  totalRevenue: string;
  gstCollected: string;
  lowStockAlerts: string;
  receivables: string;
  barcodePrompt: string;
  checkoutBill: string;
  printThermal: string;
  addProduct: string;
  addCustomer: string;
  addVoucher: string;
  exportGstr1: string;
  exportTallyXml: string;
  backupJson: string;
  auditLogs: string;
  teamRbac: string;
  integrationsApi: string;
  customizeWidgets: string;
  signOut: string;
};

const DICTIONARY: Record<LanguageCode, TranslationKeys> = {
  en: {
    navDashboard: 'Dashboard',
    navPos: 'POS & Billing',
    navStock: 'Stock & Inventory',
    navCustomers: 'Customer Master',
    navAccounts: 'Accounts & Daybook',
    navGst: 'GST & Tax Returns',
    navReports: 'Sales Analytics',
    navAdmin: 'Admin & Security',
    newInvoice: 'New Invoice',
    offlineMode: 'Offline Mode — Changes queued locally',
    syncedCloud: 'Cloud Synced',
    pendingSync: 'Sync Pending',
    installApp: 'Install App',
    signInTitle: 'Retail Accounts, Stock & GST Command Center',
    signInSubtitle: 'Sign in with Google to synchronize ledgers, barcode POS, and GST filings across devices with offline resilience.',
    signInGoogle: 'Continue with Google',
    createStoreTitle: 'Create Business Profile',
    selectBusinessType: 'Select Business Vertical',
    storeName: 'Business / Store Name',
    gstinLabel: 'GSTIN / Tax ID (Optional)',
    createStoreBtn: 'Launch Tailored Workspace',
    seedSampleData: 'Pre-load vertical starter catalog & ledgers',
    totalRevenue: 'Net Sales Revenue',
    gstCollected: 'Output GST Liability',
    lowStockAlerts: 'Low-Stock Alerts',
    receivables: 'Party Receivables',
    barcodePrompt: 'Scan barcode or search SKU / item name...',
    checkoutBill: 'Complete & Save Invoice',
    printThermal: 'Print 80mm Receipt',
    addProduct: 'Add Inventory Item',
    addCustomer: 'Add Party Ledger',
    addVoucher: 'Record Voucher',
    exportGstr1: 'Export GSTR-1 CSV',
    exportTallyXml: 'Export Tally XML',
    backupJson: 'Download Cloud Backup',
    auditLogs: 'Audit Trail',
    teamRbac: 'Team & Access Control',
    integrationsApi: 'Third-Party APIs & Webhooks',
    customizeWidgets: 'Customize Widgets',
    signOut: 'Sign Out',
  },
  hi: {
    navDashboard: 'डैशबोर्ड',
    navPos: 'पीओएस बिलिंग',
    navStock: 'स्टॉक और इन्वेंटरी',
    navCustomers: 'ग्राहक मास्टर सूची',
    navAccounts: 'खाते और रोकड़ बही',
    navGst: 'जीएसटी रिपोर्ट',
    navReports: 'बिक्री विश्लेषण',
    navAdmin: 'एडमिन और सुरक्षा',
    newInvoice: 'नया बिल',
    offlineMode: 'ऑफ़लाइन मोड — डेटा स्थानीय रूप से सुरक्षित है',
    syncedCloud: 'क्लाउड सिंक पूर्ण',
    pendingSync: 'सिंक शेष',
    installApp: 'ऐप इंस्टॉल करें',
    signInTitle: 'व्यापार लेखा, स्टॉक और जीएसटी केंद्र',
    signInSubtitle: 'ऑफ़लाइन सुरक्षा और क्लाउड सिंक के साथ अपने व्यवसाय खाते में साइन इन करें।',
    signInGoogle: 'Google से साइन इन करें',
    createStoreTitle: 'व्यवसाय प्रोफ़ाइल बनाएं',
    selectBusinessType: 'व्यवसाय का प्रकार चुनें',
    storeName: 'दुकान / व्यवसाय का नाम',
    gstinLabel: 'GSTIN नंबर (वैकल्पिक)',
    createStoreBtn: 'कार्यक्षेत्र शुरू करें',
    seedSampleData: 'प्रारंभिक स्टॉक और ग्राहक डेटा लोड करें',
    totalRevenue: 'कुल बिक्री राजस्व',
    gstCollected: 'कुल जीएसटी कर',
    lowStockAlerts: 'कम स्टॉक चेतावनी',
    receivables: 'बकाया राशि',
    barcodePrompt: 'बारकोड स्कैन करें या आइटम खोजें...',
    checkoutBill: 'बिल सुरक्षित करें',
    printThermal: 'रसीद प्रिंट करें',
    addProduct: 'नया स्टॉक जोड़ें',
    addCustomer: 'नया खाता जोड़ें',
    addVoucher: 'वाउचर दर्ज करें',
    exportGstr1: 'GSTR-1 CSV निर्यात',
    exportTallyXml: 'Tally XML निर्यात',
    backupJson: 'क्लाउड बैकअप डाउनलोड',
    auditLogs: 'ऑडिट लॉग',
    teamRbac: 'टीम और भूमिका नियंत्रण',
    integrationsApi: 'थर्ड-पार्टी API और वेबहुक',
    customizeWidgets: 'विजेट कस्टमाइज़ करें',
    signOut: 'साइन आउट',
  },
  es: {
    navDashboard: 'Panel Principal',
    navPos: 'POS y Facturación',
    navStock: 'Inventario y Stock',
    navCustomers: 'Clientes y Proveedores',
    navAccounts: 'Contabilidad y Libro',
    navGst: 'Impuestos y GST',
    navReports: 'Analítica de Ventas',
    navAdmin: 'Admin y Seguridad',
    newInvoice: 'Nueva Factura',
    offlineMode: 'Modo Sin Conexión — Cambios en cola local',
    syncedCloud: 'Sincronizado',
    pendingSync: 'Pendiente de Sync',
    installApp: 'Instalar App',
    signInTitle: 'Centro de Contabilidad, Stock e Impuestos',
    signInSubtitle: 'Inicia sesión con Google para sincronizar libros contables, escáner POS y reportes fiscales sin interrupciones.',
    signInGoogle: 'Continuar con Google',
    createStoreTitle: 'Crear Perfil Comercial',
    selectBusinessType: 'Tipo de Negocio',
    storeName: 'Nombre del Comercio',
    gstinLabel: 'ID Fiscal / GSTIN (Opcional)',
    createStoreBtn: 'Iniciar Espacio de Trabajo',
    seedSampleData: 'Cargar catálogo inicial del sector',
    totalRevenue: 'Ingresos Netos',
    gstCollected: 'Impuesto GST',
    lowStockAlerts: 'Alertas de Stock Bajo',
    receivables: 'Cuentas por Cobrar',
    barcodePrompt: 'Escanea código de barras o busca SKU...',
    checkoutBill: 'Finalizar y Guardar Factura',
    printThermal: 'Imprimir Ticket 80mm',
    addProduct: 'Agregar Producto',
    addCustomer: 'Agregar Cuenta',
    addVoucher: 'Registrar Comprobante',
    exportGstr1: 'Exportar GSTR-1 CSV',
    exportTallyXml: 'Exportar Tally XML',
    backupJson: 'Descargar Respaldo',
    auditLogs: 'Registro de Auditoría',
    teamRbac: 'Equipo y Permisos',
    integrationsApi: 'APIs y Webhooks',
    customizeWidgets: 'Personalizar Widgets',
    signOut: 'Cerrar Sesión',
  },
  ta: {
    navDashboard: 'முகப்பு',
    navPos: 'POS பில்லிங்',
    navStock: 'சரக்கு இருப்பு',
    navCustomers: 'வாடிக்கையாளர் பட்டியல்',
    navAccounts: 'கணக்கு மற்றும் பேரேடு',
    navGst: 'GST வரி அறிக்கை',
    navReports: 'விற்பனை பகுப்பாய்வு',
    navAdmin: 'நிர்வாகம் & பாதுகாப்பு',
    newInvoice: 'புதிய பில்',
    offlineMode: 'ஆஃப்லைன் நிலை — தரவு உள்ளூரில் சேமிக்கப்பட்டது',
    syncedCloud: 'கிளவுட் ஒத்திசைவு',
    pendingSync: 'ஒத்திசைவு நிலுவை',
    installApp: 'செயலியை நிறுவுக',
    signInTitle: 'வணிக கணக்கு, சரக்கு மற்றும் GST தளம்',
    signInSubtitle: 'Google மூலம் உள்நுழைந்து ஆஃப்லைன் மற்றும் கிளவுட் ஒத்திசைவுடன் செயல்படுங்கள்.',
    signInGoogle: 'Google மூலம் தொடரவும்',
    createStoreTitle: 'வணிக சுயவிவரத்தை உருவாக்குக',
    selectBusinessType: 'வணிக வகையைத் தேர்ந்தெடுக்கவும்',
    storeName: 'கடை / நிறுவனத்தின் பெயர்',
    gstinLabel: 'GSTIN எண் (விருப்பம்)',
    createStoreBtn: 'பணியிடத்தைத் தொடங்குக',
    seedSampleData: 'மாதிரி பொருட்கள் மற்றும் கணக்குகளை ஏற்றவும்',
    totalRevenue: 'மொத்த விற்பனை வருவாய்',
    gstCollected: 'வசூலிக்கப்பட்ட GST',
    lowStockAlerts: 'குறைந்த சரக்கு எச்சரிக்கை',
    receivables: 'வரவேண்டிய நிலுவை',
    barcodePrompt: 'பார்கோடு ஸ்கேன் செய்யவும் அல்லது பொருளைத் தேடவும்...',
    checkoutBill: 'பில்லைச் சேமிக்கவும்',
    printThermal: 'ரசீது அச்சிடுக',
    addProduct: 'புதிய பொருள் சேர்க்க',
    addCustomer: 'புதிய வாடிக்கையாளர்',
    addVoucher: 'ரசீது பதிவு',
    exportGstr1: 'GSTR-1 CSV ஏற்றுமதி',
    exportTallyXml: 'Tally XML ஏற்றுமதி',
    backupJson: 'கிளவுட் காப்புப்பிரதி',
    auditLogs: 'தணிக்கை பதிவுகள்',
    teamRbac: 'குழு மற்றும் அணுகல் கட்டுப்பாடு',
    integrationsApi: 'மூன்றாம் தரப்பு APIகள்',
    customizeWidgets: 'விட்ஜெட்களை மாற்றவும்',
    signOut: 'வெளியேறு',
  },
  ar: {
    navDashboard: 'لوحة التحكم',
    navPos: 'نقطة البيع والفوترة',
    navStock: 'المخزون والسلع',
    navCustomers: 'سجل العملاء والموردين',
    navAccounts: 'الحسابات والدفتر اليومي',
    navGst: 'تقارير الضرائب GST',
    navReports: 'تحليلات المبيعات',
    navAdmin: 'الإدارة والأمان',
    newInvoice: 'فاتورة جديدة',
    offlineMode: 'وضع عدم الاتصال — يتم حفظ التغييرات محلياً',
    syncedCloud: 'متزامن سحابياً',
    pendingSync: 'بانتظار المزامنة',
    installApp: 'تثبيت التطبيق',
    signInTitle: 'منصة الحسابات والمخزون والضرائب',
    signInSubtitle: 'سجل الدخول عبر Google لمزامنة الدفاتر ونقاط البيع والعمل دون انقطاع.',
    signInGoogle: 'المتابعة باستخدام Google',
    createStoreTitle: 'إنشاء ملف المتجر',
    selectBusinessType: 'اختر نوع النشاط التجاري',
    storeName: 'اسم المتجر / الشركة',
    gstinLabel: 'الرقم الضريبي GSTIN (اختياري)',
    createStoreBtn: 'إطلاق مساحة العمل',
    seedSampleData: 'تحميل بيانات تجريبية للنشاط',
    totalRevenue: 'إجمالي المبيعات',
    gstCollected: 'ضريبة المخرجات GST',
    lowStockAlerts: 'تنبيهات نقص المخزون',
    receivables: 'المستحقات لدى العملاء',
    barcodePrompt: 'امسح الباركود أو ابحث عن الصنف...',
    checkoutBill: 'إتمام وحفظ الفاتورة',
    printThermal: 'طباعة إيصال حراري',
    addProduct: 'إضافة صنف للمخزون',
    addCustomer: 'إضافة حساب طرف',
    addVoucher: 'تسجيل سند مالي',
    exportGstr1: 'تصدير GSTR-1 CSV',
    exportTallyXml: 'تصدير Tally XML',
    backupJson: 'تنزيل نسخة احتياطية',
    auditLogs: 'سجل التدقيق',
    teamRbac: 'الفريق والصلاحيات',
    integrationsApi: 'واجهات برمجة التطبيقات',
    customizeWidgets: 'تخصيص اللوحة',
    signOut: 'تسجيل الخروج',
  },
};

export function useTranslations(lang: LanguageCode): TranslationKeys {
  return DICTIONARY[lang] ?? DICTIONARY.en;
}
