import type { Row } from './commerce-shared';
import type {
  AdminOverviewData,
  AdminWarehousePricingData,
  ControlCenterData,
  CrmDetailData,
  CrmOverviewData,
  SpaceEditorData,
} from './contracts';
import type { PopupSettings } from './crm-constants';
import type { AttendanceDashboardData, EmployeesDashboardData } from './employee-attendance-shared';
import type { Layout, PositionInventory, UnitState } from './space-shared';
import type { Visual } from './visuals';

export type PortalIdentity = {
  id: string;
  name: string;
  email: string;
  role: string;
  activeWorkspaceId?: string | null;
};

export type PortalQuery = Record<string, string | undefined>;

export type AccountViewModel =
  | {
      mode: 'inventory';
      brand: string;
      portalData: any;
      inventoryInitial: any;
    }
  | {
      mode: 'booking_confirmation';
      brand: string;
      portalData: any;
      booking: any;
    }
  | {
      mode: 'payment_receipt';
      brand: string;
      portalData: any;
      payment: any;
    }
  | {
      mode: 'portal_section';
      brand: string;
      portalData: any;
      section: string;
      upgradeOpen: boolean;
    }
  | {
      mode: 'record_list';
      brand: string;
      portalData: any;
      section: string;
      rows: Row[];
    };

export type SellerPageViewModel = {
  data: any;
  section: string;
  brand: string;
};

export type MediaAdminViewModel = {
  initialKey?: string;
  targets: { kind: string; key: string; title: any }[];
  initial: any[];
};

export type RecordGalleryViewModel = {
  kind: string;
  reference: string;
  available: any[];
  assigned: any[];
  thumbnail?: any;
  variants?: { key: any; title: any; imageMedia: any }[];
};

export type AdminAnalyticsReport = {
  counts: Record<string, number>;
  funnel: number[];
  visitorsByDay: [string, number][];
  leadsByDay: [string, number][];
  bookingsByDay: [string, number][];
  revenueByDay: [string, number][];
  customerStatus: [string, number][];
  delivered: [string, number][];
  topPages: [string, number][];
  topServices: [string, number][];
  topProducts: [string, number][];
  acquisition: [string, number][];
  devices: [string, number][];
  capacity: { title: string; capacity: number; onsite: number }[];
  records: Row[];
};

export type AdminDashboardBranch =
  | { kind: 'overview'; data: AdminOverviewData; exportLink: boolean }
  | { kind: 'inbox' }
  | { kind: 'receiving'; initialRef?: string }
  | { kind: 'plans' }
  | { kind: 'saas-analytics' }
  | { kind: 'audit-logs' }
  | { kind: 'system'; email: string }
  | { kind: 'verifications'; initial: any; canFinance: boolean }
  | { kind: 'users'; initialUsers: any[]; canEditRoles: boolean }
  | { kind: 'employees'; initial: EmployeesDashboardData }
  | { kind: 'attendance'; initial: AttendanceDashboardData }
  | { kind: 'control-center'; initial: ControlCenterData; initialTab?: string }
  | { kind: 'analytics'; report: AdminAnalyticsReport; query: PortalQuery }
  | { kind: 'media'; mediaProps: MediaAdminViewModel }
  | { kind: 'team'; roles: string[] }
  | { kind: 'customer_crm_detail'; detail: CrmDetailData; staff: CrmOverviewData['staff']; canDelete: boolean }
  | {
      kind: 'customer_user_timeline';
      selectedUser: { id: string; name: string; email: string | null };
      services: Row[];
      timeline: Row[];
    }
  | {
      kind: 'customer_dashboard';
      crmData: CrmOverviewData;
      settings: PopupSettings | null;
      users: { id: string; name: string; email: string; role: string; createdAt: string }[];
      initialTab?: string;
    }
  | {
      kind: 'crud';
      area: string;
      entityKind: string;
      query: PortalQuery;
      rows: Row[];
      row?: Row;
      singleton: boolean;
      editor: boolean;
      create: boolean;
      preview?: string;
      facilities: Row[];
      adminMediaOptions: { key: string; title: string; alt: string; src: string; folder: string }[];
      calendarData: {
        warehouses: { key: string; title: any }[];
        bookings: any[];
        slots: any[];
        blocks: any[];
        initialDocks: any[];
      } | null;
      bookingOpsSlots: Row[];
      recordGalleryProps: RecordGalleryViewModel | null;
    };

export type AdminDashboardViewModel =
  | { denied: true }
  | {
      denied: false;
      accessible: string[][];
      area: string;
      title: string;
      brand: string;
      accountName: string;
      noticeCount: number;
      branch: AdminDashboardBranch;
    };

export type WarehouseAdminOverviewModel = {
  id: string;
  today: string;
  layout: Layout;
  states: Record<string, string>;
  previewScale: number;
  background?: { src: string; alt: string };
  metrics: readonly (readonly [string, string | number, string, string])[];
  dates: string[];
  confirmed: Row[];
  activeHoldsCount: number;
  typeSummary: [string, number][];
  zones: [string, number][];
  customerList: { id: string; name: string; avatar?: string }[];
  inventory: {
    id: string;
    bookingKey: string;
    title: string;
    sku: string;
    position: string;
    avail: number;
    img?: { src: string; alt: string };
  }[];
  recentActivity: Row[];
};

export type WarehouseAdminBranch =
  | { kind: 'layouts_root'; records: Row[] }
  | { kind: 'layout_editor'; id: string; view: string; initial: SpaceEditorData }
  | { kind: 'pricing'; id: string; view: string; initial: AdminWarehousePricingData }
  | { kind: 'empty_layout'; id: string; view: string }
  | {
      kind: 'availability';
      id: string;
      view: string;
      layout: Layout;
      start: string;
      end: string;
      states: Record<string, UnitState>;
      version: number;
      blocks: any[];
      holds: any[];
      bookings: Row[];
      background?: Visual;
    }
  | {
      kind: 'booking_detail';
      id: string;
      view: string;
      layout: Layout;
      chosen: Row;
      inventory: any[];
      slots: { key: string; date: string; time: string }[];
      media: { key: string; title: string }[];
      notes: Row[];
    }
  | { kind: 'bookings_list'; id: string; view: string; rows: Row[] }
  | {
      kind: 'logistics';
      id: string;
      view: string;
      facilityTitle: string;
      asns: any[];
      docks: any[];
      restockAlerts: any[];
      capacityAlerts: any[];
    }
  | { kind: 'overview'; id: string; view: string; overview: WarehouseAdminOverviewModel };

export type WarehouseAdminViewModel =
  | { denied: true }
  | {
      denied: false;
      eligible: string[][];
      layoutsRoot: boolean;
      whGuideId: string;
      title: string;
      brand: string;
      accountName: string;
      branch: WarehouseAdminBranch;
    };

export type MappedFacilityCard = {
  key: string;
  title: any;
  description?: any;
  openingHours?: any;
  restrictions?: any;
  contact?: any;
  preview: boolean;
  terms?: any;
  minDays: number;
  maxDays: number;
  media?: any;
  image: Visual;
  bayCount: number;
};

export type WarehouseDirectoryViewModel = {
  booking: boolean;
  query: PortalQuery;
  facilities: MappedFacilityCard[];
  customHubs?: any[];
  volumetricBufferPct: number;
  waPhone?: string;
  waEnabled: boolean;
};

export type WarehousePublicViewModel =
  | { kind: 'directory'; dir: WarehouseDirectoryViewModel }
  | {
      kind: 'facility_detail';
      id: string;
      facility: Row;
      image: Visual;
      openPositionsCount: number;
      totalUnitsCount: number;
      totalSqFt: number;
      waPhone?: string;
      waEnabled: boolean;
    }
  | { kind: 'hold_expired'; warehouse: string; start: string; end: string }
  | {
      kind: 'checkout';
      hold: any;
      place: {
        key: string;
        title: any;
        addons: any[];
        restrictions: any;
        terms: any;
        depositPercent: any;
      };
      ready: boolean;
      sandboxAllowed: boolean;
      preview: boolean;
      documents: boolean;
      name: string;
      email: string;
      layout: Layout;
      occupancy?: Record<string, PositionInventory>;
    }
  | {
      kind: 'confirmation';
      booking: Row;
      confirmed: boolean;
      mappedDesign: Layout | null;
      occupancy?: Record<string, PositionInventory>;
      gatePass: any | null;
      waPhone?: string;
      waEnabled: boolean;
    }
  | {
      kind: 'map';
      id: string;
      warehouseTitle: any;
      preview: boolean;
      signedIn: boolean;
      query: PortalQuery;
      layout: Layout;
      version: number;
      assets: { background?: Visual; images: Record<string, Visual> };
      initialHold: any | null;
    };
