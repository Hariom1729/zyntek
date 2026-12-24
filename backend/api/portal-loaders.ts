import { notFound, redirect } from 'next/navigation';
import { areas, editable } from '@shared/admin-config';
import { active, type Row } from '@shared/commerce-shared';
import type {
  AccountViewModel,
  AdminDashboardBranch,
  AdminDashboardViewModel,
  MediaAdminViewModel,
  PortalIdentity,
  PortalQuery,
  RecordGalleryViewModel,
  SellerPageViewModel,
  WarehouseAdminBranch,
  WarehouseAdminOverviewModel,
  WarehouseAdminViewModel,
  WarehouseDirectoryViewModel,
  WarehousePublicViewModel,
} from '@shared/portal-view-contracts';
import {
  asDate,
  daysBetween,
  indiaDate,
  inr,
  iso,
  rangeSchema,
  type Layout,
} from '@shared/space-shared';
import { visuals } from '@shared/visuals';
import { analytics } from '@backend/admin/admin';
import { listAttendanceDashboard } from '@backend/admin/attendance';
import { getControlCenterData } from '@backend/admin/control-center';
import { getCustomerDetail, getPopupSettings, listCustomersAndLeads } from '@backend/admin/crm';
import { listEmployeesDashboard } from '@backend/admin/employees';
import { getOverview } from '@backend/admin/overview';
import {
  getAdminVerificationsData,
  getCustomerPortalData,
  getSellerHubData,
  listSegmentedUsers,
} from '@backend/admin/portals';
import { getSiteConfig } from '@backend/admin/site-config';
import { allowed, roles } from '@backend/auth/auth';
import { paymentMode } from '@backend/commerce/commerce';
import { getOwnedBookingNormalized } from '@backend/commerce/normalized-commerce';
import { getRazorpayConfig } from '@backend/commerce/razorpay-server';
import { db, get, list } from '@backend/db/db';
import { decryptUserPhone } from '@backend/db/pii';
import { isMediaAsset, mediaFields, mediaVisual, publicMedia, resolvedVisual } from '@backend/ops/media';
import { buildBookingGatePass } from '@backend/warehouse/gate-pass';
import { listAsns, listDispatchRequests, listDockAppointments } from '@backend/warehouse/logistics';
import { getLogisticsOverview } from '@backend/warehouse/marketplace-sync';
import {
  adminLiveHolds,
  adminWarehousePricing,
  availability,
  mappedAvailability,
  mappedFacilities,
  mappedWarehouse,
  presentHold,
  publicSpaceLayout,
  spaceBlocks,
  spaceEditor,
  warehouseRecord,
} from '@backend/warehouse/warehouse-spaces';
import {
  cachedCmsModule,
  cachedEntryGet,
  cachedMappedFacilities,
  cachedPublicMediaMap,
} from './public-cache';

const nextDayFromToday = (days = 1) => iso(new Date(asDate(indiaDate()).getTime() + days * 86400_000));

// ============================================================================
// 1. Account Portal Loader
// ============================================================================

const accountNames = [
  ['', 'Overview'],
  ['orders', 'My Orders & Payments'],
  ['services', 'Service Requests'],
  ['support', 'Support Tickets'],
  ['profile', 'Profile & Addresses'],
  ['bookings', 'Warehouse bookings'],
  ['payments', 'Payments and receipts'],
  ['inventory', 'Inventory & Inbound'],
  ['documents', 'Documents'],
  ['chat', 'Assistant history'],
  ['milestones', 'Completed work'],
  ['notifications', 'Notifications'],
] as const;

const privateSections: Record<string, string[]> = {
  bookings: ['booking'],
  orders: ['order'],
  payments: ['payment'],
  services: ['lead'],
  support: ['lead', 'ticket'],
  documents: ['document'],
  chat: ['conversation'],
  milestones: ['milestone'],
  notifications: ['notification'],
};

export async function loadAccountPageData({
  current,
  section,
  receipt,
  confirmation,
  upgrade,
  brand = 'ZYNTEK',
}: {
  current: PortalIdentity;
  section: string;
  receipt?: string;
  confirmation?: string;
  upgrade?: string;
  brand?: string;
}): Promise<AccountViewModel> {
  if (section && !accountNames.some(([key]) => key === section)) notFound();
  if (section === 'inventory') {
    const [portalData, overview, asns, dispatches, docks] = await Promise.all([
      getCustomerPortalData(current.id),
      getLogisticsOverview({ ownerId: current.id }),
      listAsns({ ownerId: current.id }),
      listDispatchRequests({ ownerId: current.id }),
      listDockAppointments({ ownerId: current.id }),
    ]);
    return {
      mode: 'inventory',
      brand,
      portalData,
      inventoryInitial: { ...overview, asns, dispatches, docks },
    };
  }

  const portalData = await getCustomerPortalData(current.id);
  if (section === 'bookings' && confirmation) {
    const booking = portalData.bookings.find(
      (row) => row.key === confirmation && row.receipt && row.receivingAddress,
    );
    if (!booking) notFound();
    return { mode: 'booking_confirmation', brand, portalData, booking };
  }
  if (section === 'payments' && receipt) {
    const payment = portalData.payments.find((row) => row.receipt === receipt);
    if (!payment) notFound();
    return { mode: 'payment_receipt', brand, portalData, payment };
  }
  if (['', 'orders', 'services', 'support', 'profile', 'bookings'].includes(section)) {
    return {
      mode: 'portal_section',
      brand,
      portalData,
      section,
      upgradeOpen: upgrade === 'seller',
    };
  }
  const groups = privateSections[section] ?? ['booking', 'order', 'payment', 'notification', 'milestone'];
  const rows = (await Promise.all(groups.map((kind) => list(kind, db, current.id))))
    .flat()
    .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
  return { mode: 'record_list', brand, portalData, section, rows };
}

// ============================================================================
// 2. Seller Portal Loader
// ============================================================================

export async function loadSellerPageData({
  current,
  section,
  brand,
}: {
  current: PortalIdentity;
  section: string;
  brand: string;
}): Promise<SellerPageViewModel> {
  const valid = ['', 'verification', 'products', 'warehouses', 'inventory', 'inbound', 'billing', 'team', 'settings'];
  if (!valid.includes(section)) notFound();
  const data = await getSellerHubData(current.id, current.activeWorkspaceId);
  return { data, section, brand };
}

// ============================================================================
// 3. Media Admin & Record Gallery Loaders
// ============================================================================

const mediaDestinations = [
  ['settings', 'settings'],
  ['product', 'products'],
  ['service', 'services'],
  ['warehouse', 'warehouses'],
  ['blog', 'blog'],
  ['testimonial', 'testimonials'],
  ['chatbot', 'chatbot'],
  ['profile', 'customers'],
] as const;

export async function loadMediaAdminData({
  role,
  initialKey,
}: {
  role: string;
  initialKey?: string;
}): Promise<MediaAdminViewModel> {
  const [images, ...locations] = await Promise.all([
    list('media'),
    ...mediaDestinations.map(async ([kind, page]) =>
      (await allowed(role, kind === 'profile' ? 'customer' : kind))
        ? (await list(kind)).filter((row) => !row.archived).map((row) => ({ kind, page, row }))
        : [],
    ),
  ]);
  const targets = locations.flat();
  return {
    initialKey,
    targets: targets.map(({ kind, row }) => ({
      kind,
      key: row.key,
      title:
        row.title ||
        row.name ||
        (kind === 'settings' ? 'Website settings' : kind === 'chatbot' ? 'Assistant settings' : row.key),
    })),
    initial: images
      .filter((asset) => isMediaAsset(asset) && !asset.archived)
      .map((asset) => ({
        key: asset.key,
        title: asset.title,
        alt: asset.alt,
        caption: asset.caption,
        source: asset.source,
        folder: asset.folder,
        tags: asset.tags,
        published: asset.published,
        width: asset.width,
        height: asset.height,
        originalBytes: asset.originalBytes,
        desktopBytes: asset.desktopBytes,
        mobileBytes: asset.mobileBytes,
        desktopCrop: asset.desktopCrop,
        mobileCrop: asset.mobileCrop,
        visual: mediaVisual(asset, true),
        uses: targets.flatMap(({ kind, row, page }) =>
          mediaFields(editable, kind, row, asset.key).map((use) => ({
            label: row.title ? row.title + ' · ' + use.label : use.label,
            href:
              '/admin/' +
              page +
              (['settings', 'chatbot', 'profile'].includes(kind)
                ? ''
                : '?record=' + encodeURIComponent(row.key)),
          })),
        ),
      })),
  };
}

export async function loadRecordGalleryData(row: Row): Promise<RecordGalleryViewModel> {
  const available = (await list('media'))
    .filter((asset) => !asset.archived && isMediaAsset(asset))
    .map((asset) => ({
      key: asset.key,
      title: asset.title,
      published: asset.published,
      image: mediaVisual(asset, true),
    }));
  const entries = new Map(available.map((asset) => [asset.key, asset]));
  const raw = row.kind === 'warehouse' ? row.galleryMedia : row.media;
  const keys: string[] = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const display = (key: string) => entries.get(key) ?? { key, title: 'Unavailable image', published: false };
  return {
    kind: row.kind,
    reference: row.key,
    available,
    assigned: keys.map(display),
    thumbnail: row.thumbnailMedia ? display(row.thumbnailMedia) : undefined,
    variants: row.variants?.map(({ key, title, imageMedia }: Row) => ({ key, title, imageMedia })),
  };
}

// ============================================================================
// 4. Admin Dashboard Loader
// ============================================================================

export async function loadAdminDashboardData({
  current,
  area,
  query,
  brand,
}: {
  current: PortalIdentity;
  area: string;
  query: PortalQuery;
  brand: string;
}): Promise<AdminDashboardViewModel> {
  const accessible = (
    await Promise.all(areas.map(async (item) => (!item[2] || (await allowed(current.role, item[2])) ? item : null)))
  ).filter((item): item is (typeof areas)[number] => item !== null);
  const selected = accessible.find(([id]) => id === area);
  if (!selected) return { denied: true };
  const [, title, kind] = selected;

  let branch: AdminDashboardBranch;
  if (area === 'overview') {
    branch = {
      kind: 'overview',
      data: await getOverview(current.role, query),
      exportLink: accessible.some(([id]) => id === 'analytics'),
    };
  } else if (area === 'inbox') {
    branch = { kind: 'inbox' };
  } else if (area === 'receiving') {
    branch = { kind: 'receiving', initialRef: query.ref };
  } else if (area === 'plans') {
    branch = { kind: 'plans' };
  } else if (area === 'saas-analytics') {
    branch = { kind: 'saas-analytics' };
  } else if (area === 'audit-logs' && !query.record) {
    branch = { kind: 'audit-logs' };
  } else if (area === 'system') {
    branch = { kind: 'system', email: current.email };
  } else if (area === 'verifications') {
    branch = {
      kind: 'verifications',
      initial: await getAdminVerificationsData(),
      canFinance: await allowed(current.role, 'payment'),
    };
  } else if (area === 'users') {
    branch = {
      kind: 'users',
      initialUsers: await listSegmentedUsers(),
      canEditRoles: await allowed(current.role, 'team'),
    };
  } else if (area === 'employees') {
    branch = {
      kind: 'employees',
      initial: await listEmployeesDashboard(),
    };
  } else if (area === 'attendance') {
    branch = {
      kind: 'attendance',
      initial: await listAttendanceDashboard({
        workDate: query.date,
        warehouseId: query.warehouse,
        status: query.status,
      }),
    };
  } else if (area === 'control-center') {
    branch = {
      kind: 'control-center',
      initial: await getControlCenterData(current.role),
      initialTab: query.tab,
    };
  } else if (area === 'analytics') {
    branch = {
      kind: 'analytics',
      report: await analytics(query.start, query.end),
      query,
    };
  } else if (area === 'media') {
    branch = {
      kind: 'media',
      mediaProps: await loadMediaAdminData({ role: current.role, initialKey: query.asset }),
    };
  } else if (kind === 'team') {
    branch = { kind: 'team', roles: [...Object.keys(roles), 'seller', 'customer'] };
  } else if (kind === 'customer') {
    const output = await db.user.findMany({
      select: { id: true, name: true, email: true, phone: true, role: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
    const crmRecord = query.record
      ? await db.crmCustomer.findUnique({ where: { id: query.record }, select: { id: true } })
      : null;
    const selectedUser = output.find((account) => account.id === (query.user || query.record));
    if (crmRecord) {
      const [detail, crmData] = await Promise.all([getCustomerDetail(crmRecord.id), listCustomersAndLeads()]);
      branch = {
        kind: 'customer_crm_detail',
        detail,
        staff: crmData.staff,
        canDelete: ['super-admin', 'operations-manager'].includes(current.role),
      };
    } else if (selectedUser) {
      const scopes = (
        await Promise.all(
          ['lead', 'booking', 'order', 'payment', 'ticket'].map(async (scope) =>
            (await allowed(current.role, scope)) ? scope : null,
          ),
        )
      ).filter((scope): scope is string => scope !== null);
      const timeline = (
        await Promise.all([...scopes, 'milestone'].map((scope) => list(scope, db, selectedUser.id)))
      )
        .flat()
        .toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
      branch = {
        kind: 'customer_user_timeline',
        selectedUser: { id: selectedUser.id, name: selectedUser.name, email: selectedUser.email },
        services: await list('service'),
        timeline,
      };
    } else {
      const [crmData, popupSettings] = await Promise.all([listCustomersAndLeads(), getPopupSettings()]);
      branch = {
        kind: 'customer_dashboard',
        crmData,
        settings: (await allowed(current.role, 'settings')) ? popupSettings : null,
        users: output.map((u) => ({
          ...u,
          email: u.email ?? decryptUserPhone(u) ?? '',
          createdAt: u.createdAt.toISOString(),
        })),
        initialTab: query.tab,
      };
    }
  } else {
    const source = area === 'transcripts' ? 'conversation' : area === 'refunds' ? 'refund' : kind;
    const facilities = ['warehouse', 'slot'].includes(kind) ? await list('warehouse') : [];
    const rows: Row[] =
      kind === 'role'
        ? Object.entries(roles)
            .filter(([key]) => key !== 'super-admin')
            .map(([key, permissions]) => ({
              key,
              permissions,
              kind: 'role',
              ownerId: null,
              createdAt: '',
              updatedAt: '',
              status: 'active',
            }))
        : await list(source);
    const singleton = ['settings', 'chatbot'].includes(kind) && area !== 'transcripts';
    const row = query.record
      ? (await get(source, query.record)) ?? rows.find((record) => record.key === query.record)
      : singleton
        ? rows[0]
        : undefined;
    const managed = !!editable[kind] && area !== 'transcripts';
    const editor = managed && (!!row || singleton || query.mode === 'new' || (query.mode === 'copy' && !!query.record));
    const create = managed && !singleton && !['lead', 'ticket', 'order', 'role'].includes(kind);
    const preview = row && ({ service: '/services/', product: '/products/', blog: '/blog/' }[kind]);
    const rawCalendarData =
      area === 'calendar' && !row && query.mode !== 'new'
        ? await Promise.all([
            allowed(current.role, 'booking').then((ok) => (ok ? list('booking') : [])),
            db.storageAllocation.findMany({ where: { kind: { in: ['maintenance', 'reserved'] } } }),
            listDockAppointments(),
          ])
        : null;
    const calendarData = rawCalendarData
      ? {
          warehouses: facilities.filter((f) => !f.archived).map((f) => ({ key: f.key, title: f.title })),
          bookings: rawCalendarData[0].map((b) => ({
            key: b.key,
            facility: b.facility,
            facilityName: b.facilityName ?? b.facility,
            company: b.company ?? 'Customer',
            start: b.start,
            end: b.end,
            appointmentDate: b.appointmentDate,
            time: b.time,
            status: b.status,
            positionCodes: b.positionCodes,
          })),
          slots: rows
            .filter((s) => !s.archived)
            .map((s) => ({
              key: s.key,
              facility: s.facility,
              date: s.date,
              time: s.time,
              capacity: s.capacity,
              published: s.published,
            })),
          blocks: Object.values(
            rawCalendarData[1].reduce<
              Record<
                string,
                { key: string; warehouse: string; start: string; end: string; kind: string; positions: string[]; note?: string }
              >
            >((acc, alloc) => {
              const k = alloc.blockKey ?? alloc.id;
              if (!acc[k]) {
                acc[k] = {
                  key: k,
                  warehouse: alloc.warehouse,
                  start: iso(alloc.start),
                  end: iso(alloc.end),
                  kind: alloc.kind,
                  positions: [alloc.position],
                  note: alloc.note ?? undefined,
                };
              } else {
                acc[k].positions.push(alloc.position);
              }
              return acc;
            }, {}),
          ),
          initialDocks: rawCalendarData[2],
        }
      : null;

    const adminMediaOptions =
      kind === 'product' && editor
        ? (await list('media'))
            .filter((asset) => !asset.archived && isMediaAsset(asset))
            .map((asset) => ({
              key: asset.key,
              title: String(asset.title ?? 'Image'),
              alt: String(asset.alt ?? asset.title ?? 'Image'),
              src: mediaVisual(asset, true).src,
              folder: String(asset.folder ?? ''),
            }))
        : [];

    const bookingOpsSlots =
      kind === 'booking' && row && !row.mapped
        ? (await list('slot')).filter((s) => s.facility === row.facility)
        : [];

    const recordGalleryProps =
      row &&
      editor &&
      query.mode !== 'preview' &&
      query.mode !== 'copy' &&
      ['product', 'service', 'warehouse'].includes(kind) &&
      (await allowed(current.role, 'media'))
        ? await loadRecordGalleryData(row)
        : null;

    branch = {
      kind: 'crud',
      area,
      entityKind: kind,
      query,
      rows,
      row,
      singleton,
      editor,
      create,
      preview,
      facilities,
      adminMediaOptions,
      calendarData,
      bookingOpsSlots,
      recordGalleryProps,
    };
  }

  const noticeCount = accessible.some(([id]) => id === 'notifications')
    ? (await list('notification')).filter(
        (row) => row.status === 'pending' && !row.emailSentAt && !row.whatsappSentAt,
      ).length
    : 0;

  return {
    denied: false,
    accessible,
    area,
    title,
    brand,
    accountName: current.name,
    noticeCount,
    branch,
  };
}

// ============================================================================
// 5. Warehouse Admin Loader
// ============================================================================

async function buildWarehouseOverviewModel({
  facility,
  layout,
  states,
  capacity,
  finance,
  bookkeeping,
  background,
}: {
  facility: Row;
  layout: Layout;
  states: Record<string, string>;
  capacity: ReturnType<Awaited<ReturnType<typeof mappedAvailability>>['capacity']>;
  finance: boolean;
  bookkeeping: boolean;
  background?: { src: string; alt: string };
}): Promise<WarehouseAdminOverviewModel> {
  const id = facility.key;
  const today = indiaDate();
  const [holds, all, media, payments, inventory, audits, users, profiles] = await Promise.all([
    db.warehouseSpaceHold.findMany({ where: { warehouse: id } }),
    bookkeeping ? list('booking') : [],
    publicMedia(),
    finance && bookkeeping ? list('payment') : [],
    bookkeeping
      ? db.warehouseInventory.findMany({ where: { warehouse: id }, orderBy: { updatedAt: 'desc' }, take: 8 })
      : [],
    list('audit'),
    db.user.findMany({ select: { id: true, name: true, email: true } }),
    list('profile'),
  ]);
  const bookings = all.filter((row) => row.mapped && row.facility === id);
  const counts = {
    capacity: capacity.usable,
    used: capacity.occupied,
    available: capacity.available,
    maintenance: Object.values(states).filter((state) => state === 'maintenance').length,
    occupancy: capacity.percentage == null ? 'Unavailable' : Math.round(capacity.percentage) + '%',
  };
  const activeHolds = holds.filter(
    (row) => ['held', 'payment_started'].includes(row.state) && row.expiresAt > new Date(),
  );
  const confirmed = bookings.filter(
    (row) => row.paidAt && ['confirmed', 'rescheduled', 'active', 'completed'].includes(row.status),
  );
  const dates = [...Array(14)].map((_, index) => nextDayFromToday(index - 13));
  const lastPayments = payments.filter((payment) => bookings.some((row) => row.key === payment.reference));
  const revenue = lastPayments.reduce((sum, row) => sum + row.amount - (row.refunded ?? 0), 0);
  const typeSummary = Object.entries(
    confirmed.reduce<Record<string, number>>((result, row) => {
      const payment = lastPayments.find((p) => p.reference === row.key);
      const types = new Set<string>((row.quoteUnits ?? []).map((unit: Row) => unit.type));
      const value = payment ? payment.amount - (payment.refunded ?? 0) : 0;
      for (const type of types) result[type] = (result[type] ?? 0) + Math.round(value / types.size);
      return result;
    }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const zones = Object.entries(
    confirmed
      .flatMap((row) => row.quoteUnits ?? [])
      .reduce<Record<string, number>>((result, unit: Row) => {
        const zone = unit.zone || 'Unzoned';
        result[zone] = (result[zone] ?? 0) + 1;
        return result;
      }, {}),
  ).sort((a, b) => b[1] - a[1]);
  const customerIds = [...new Set(confirmed.map((row) => row.ownerId).filter(Boolean))] as string[];
  const userMap = new Map(users.map((u) => [u.id, u]));
  const customerList = customerIds.slice(0, 8).map((uid) => {
    const u = userMap.get(uid);
    const prof = profiles.find((p) => p.ownerId === uid);
    return { id: uid, name: u?.name ?? 'Customer', avatar: resolvedVisual(media, prof?.avatarMedia)?.src };
  });
  const recentActivity = audits
    .filter((row) => row.reference === id || bookings.some((b) => b.key === row.booking))
    .slice(0, 6);
  const previewScale = Math.min(1, 310 / Math.max(1, layout.width));
  const metrics = [
    ['Occupancy today', counts.occupancy, `${counts.used} of ${counts.capacity} occupied`, 'admin.kpi.occupancy'],
    ['Available today', counts.available, `${counts.maintenance} under maintenance`, 'admin.wh.states'],
    ['Confirmed bookings', confirmed.length, `${activeHolds.length} live hold(s)`, 'admin.kpi.bookings'],
    ['Net revenue', finance ? inr(revenue) : '—', `${customerIds.length} active customer(s)`, 'admin.kpi.netRevenue'],
  ] as const;

  return {
    id,
    today,
    layout,
    states,
    previewScale,
    background,
    metrics,
    dates,
    confirmed,
    activeHoldsCount: activeHolds.length,
    typeSummary,
    zones,
    customerList,
    inventory: inventory.slice(0, 4).map((item) => {
      const img = item.media ? media.get(item.media) : undefined;
      const avail = item.received + item.returned - item.dispatched - item.damaged;
      return {
        id: item.id,
        bookingKey: item.bookingKey,
        title: item.title,
        sku: item.sku,
        position: item.position,
        avail,
        img: img ? { src: img.src, alt: img.alt } : undefined,
      };
    }),
    recentActivity,
  };
}

export async function loadWarehouseAdminData({
  path,
  query,
  current,
  brand,
}: {
  path: string[];
  query: PortalQuery;
  current: PortalIdentity | null;
  brand: string;
}): Promise<WarehouseAdminViewModel> {
  if (!current || !(await allowed(current.role, 'warehouse'))) return { denied: true };
  if (path.length > 4) notFound();
  const layoutsRoot = path[1] === 'warehouse-layout-editor';
  const id = layoutsRoot ? undefined : path[2];
  const view = path[3] ?? '';
  const eligible = (
    await Promise.all(areas.map(async (item) => (!item[2] || (await allowed(current.role, item[2])) ? item : null)))
  ).filter((item): item is (typeof areas)[number] => item !== null);
  const accessRole = roles[current.role as keyof typeof roles];
  if (!accessRole?.includes('warehouse') && !eligible.some(([item]) => item === 'warehouses')) {
    return { denied: true };
  }

  let title = 'Warehouse layout editor';
  let branch: WarehouseAdminBranch;
  if (layoutsRoot) {
    branch = { kind: 'layouts_root', records: await list('warehouse') };
  } else {
    if (!id) notFound();
    const facility = await warehouseRecord(id);
    const permission = await allowed(current.role, 'media');
    title = facility.title;
    if (view === 'layout') {
      branch = { kind: 'layout_editor', id, view, initial: await spaceEditor(id, permission) };
    } else if (view === 'pricing') {
      branch = { kind: 'pricing', id, view, initial: await adminWarehousePricing(id) };
    } else {
      const editor = await spaceEditor(id, permission);
      const layout = editor.published;
      const range = rangeSchema.safeParse({ start: query.start, end: query.end });
      const { start, end } =
        range.success && daysBetween(range.data.start, range.data.end) <= 366
          ? range.data
          : { start: indiaDate(), end: nextDayFromToday() };
      if (!layout) {
        branch = { kind: 'empty_layout', id, view };
      } else if (view === 'availability') {
        const [snapshot, blocks, liveHolds, allBookings] = await Promise.all([
          availability(id, start, end, db, true),
          spaceBlocks(id),
          adminLiveHolds(id),
          list('booking'),
        ]);
        const overlapping = allBookings.filter(
          (b) =>
            b.mapped &&
            b.facility === id &&
            b.start < end &&
            b.end > start &&
            !['cancelled', 'expired', 'payment_failed', 'refunded'].includes(b.status),
        );
        branch = {
          kind: 'availability',
          id,
          view,
          layout,
          start,
          end,
          states: snapshot.states,
          version: snapshot.version,
          blocks,
          holds: liveHolds,
          bookings: overlapping,
          background: editor.media.find((row) => row.key === layout.background)?.visual,
        };
      } else if (view === 'bookings') {
        if (!(await allowed(current.role, 'booking'))) return { denied: true };
        const rows = (await list('booking')).filter((row) => row.mapped && row.facility === id);
        const chosen = query.record ? rows.find((row) => row.key === query.record) : undefined;
        if (chosen) {
          const [inventory, slots, notes, assets] = await Promise.all([
            db.warehouseInventory.findMany({ where: { bookingKey: chosen.key }, orderBy: { updatedAt: 'desc' } }),
            list('slot'),
            list('warehouse-internal-note'),
            publicMedia(),
          ]);
          branch = {
            kind: 'booking_detail',
            id,
            view,
            layout,
            chosen,
            inventory: inventory.map((row) => ({ ...row, image: row.media ? assets.get(row.media) : undefined })),
            slots: slots.filter((row) => row.facility === id && active(row)).map(({ key, date, time }) => ({ key, date, time })),
            media: editor.media.filter((row) => row.published).map(({ key, title: t }) => ({ key, title: t })),
            notes: notes.filter((row) => row.warehouse === id && row.reference === chosen.key),
          };
        } else {
          branch = { kind: 'bookings_list', id, view, rows };
        }
      } else if (view === 'logistics') {
        const [overview, asns, docks] = await Promise.all([
          getLogisticsOverview({ warehouse: id }),
          listAsns({ warehouse: id }),
          listDockAppointments({ warehouse: id }),
        ]);
        branch = {
          kind: 'logistics',
          id,
          view,
          facilityTitle: facility.title,
          asns,
          docks,
          restockAlerts: overview.restockAlerts,
          capacityAlerts: overview.capacityAlerts,
        };
      } else if (view) {
        notFound();
      } else {
        const snapshot = await mappedAvailability(id, indiaDate(), nextDayFromToday(), db, true);
        const overview = await buildWarehouseOverviewModel({
          facility,
          layout,
          states: snapshot.snapshot.states,
          capacity: snapshot.capacity(),
          finance: await allowed(current.role, 'payment'),
          bookkeeping: await allowed(current.role, 'booking'),
          background: editor.media.find((row) => row.key === layout.background)?.visual,
        });
        branch = { kind: 'overview', id, view, overview };
      }
    }
  }

  const whGuideId = !id ? 'admin.warehouse-layout-editor' : `admin.wh.${view || 'overview'}`;
  return {
    denied: false,
    eligible,
    layoutsRoot,
    whGuideId,
    title,
    brand,
    accountName: current.name,
    branch,
  };
}

// ============================================================================
// 6. Warehouse Public & Directory Loaders
// ============================================================================

type Mapped = Awaited<ReturnType<typeof mappedFacilities>>[number];

export async function loadWarehouseDirectoryData({
  facilities,
  booking = false,
  query = {},
}: {
  facilities: Mapped[];
  booking?: boolean;
  query?: PortalQuery;
}): Promise<WarehouseDirectoryViewModel> {
  const [assets, posGroups, site, siteConfig, networkCms] = await Promise.all([
    cachedPublicMediaMap(),
    db.storagePosition.groupBy({ by: ['warehouse'], _count: true }),
    cachedEntryGet('settings', 'website'),
    getSiteConfig(),
    booking ? Promise.resolve(null) : cachedCmsModule('network_cases_workflow'),
  ]);
  const posCountMap = new Map<string, number>(posGroups.map((g) => [g.warehouse, g._count]));
  return {
    booking,
    query,
    facilities: facilities.map((f) => ({
      ...f,
      image: (f.media ? assets.get(f.media) : undefined) ?? visuals.hero,
      bayCount: posCountMap.get(f.key) ?? 55,
    })),
    customHubs: networkCms?.hubs,
    volumetricBufferPct: siteConfig.calculators.volumetricBufferPct,
    waPhone: site?.whatsapp ? String(site.whatsapp) : undefined,
    waEnabled: site?.whatsappEnabled !== false,
  };
}

export async function loadWarehousePublicData({
  path,
  query,
  current,
  preloadedMapped,
}: {
  path: string[];
  query: PortalQuery;
  current: PortalIdentity | null;
  preloadedMapped?: Mapped[];
}): Promise<WarehousePublicViewModel> {
  const [, id, view] = path;
  if (path[0] === 'warehouses') {
    if (view) notFound();
    if (!id) {
      return {
        kind: 'directory',
        dir: await loadWarehouseDirectoryData({
          facilities: preloadedMapped ?? (await cachedMappedFacilities()),
        }),
      };
    }
    const { facility, design } = await mappedWarehouse(id);
    const [assets, site] = await Promise.all([
      cachedPublicMediaMap(),
      cachedEntryGet('settings', 'website'),
    ]);
    const image =
      assets.get(facility.galleryMedia?.[0]) ??
      (design.background ? assets.get(design.background) : undefined) ??
      visuals.hero;
    return {
      kind: 'facility_detail',
      id,
      facility,
      image,
      openPositionsCount: design.units.filter((unit) => unit.state === 'open').length,
      totalUnitsCount: design.units.length,
      totalSqFt: design.units.reduce((sum, u) => sum + u.width * u.length, 0),
      waPhone: site?.whatsapp ? String(site.whatsapp) : facility.contact,
      waEnabled: site?.whatsappEnabled !== false,
    };
  }

  if (!id) {
    return {
      kind: 'directory',
      dir: await loadWarehouseDirectoryData({
        facilities: preloadedMapped ?? (await cachedMappedFacilities()),
        query,
        booking: true,
      }),
    };
  }

  if (id === 'checkout' && !view) {
    if (!query.hold) redirect('/warehouse-booking');
    if (!current) redirect('/login?next=' + encodeURIComponent('/warehouse-booking/checkout?hold=' + query.hold));
    if (!/^[0-9a-f-]{36}$/i.test(query.hold)) notFound();
    const hold = await db.warehouseSpaceHold.findFirst({ where: { id: query.hold, ownerId: current.id } });
    if (!hold) notFound();
    if (hold.state === 'confirmed' && hold.bookingKey) {
      redirect('/warehouse-booking/confirmation/' + hold.bookingKey);
    }
    if (!['held', 'payment_started'].includes(hold.state) || hold.expiresAt <= new Date()) {
      return {
        kind: 'hold_expired',
        warehouse: hold.warehouse,
        start: iso(hold.start),
        end: iso(hold.end),
      };
    }
    const [{ facility, design }, liveAvail] = await Promise.all([
      mappedWarehouse(hold.warehouse),
      mappedAvailability(hold.warehouse, iso(hold.start), iso(hold.end)).catch(() => null),
    ]);
    const docsEnabled =
      !!process.env.S3_BUCKET ||
      process.env.NODE_ENV !== 'production' ||
      /^https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/.test(process.env.APP_URL ?? '');
    return {
      kind: 'checkout',
      hold: presentHold(hold),
      place: {
        key: facility.key,
        title: facility.title,
        addons: facility.addons ?? [],
        restrictions: facility.restrictions,
        terms: facility.terms,
        depositPercent: facility.depositPercent,
      },
      ready: paymentMode().ready,
      sandboxAllowed: getRazorpayConfig().sandboxAllowed,
      preview: facility.previewOnly === true,
      documents: docsEnabled,
      name: current.name,
      email: current.email,
      layout: design,
      occupancy: liveAvail?.snapshot.occupancy,
    };
  }

  if (id === 'confirmation' && view) {
    if (!current) redirect('/login?next=' + encodeURIComponent('/warehouse-booking/confirmation/' + view));
    const booking = await getOwnedBookingNormalized(view, current.id, false).catch(() => null);
    if (!booking?.mapped || booking.ownerId !== current.id) notFound();
    const confirmed = ['confirmed', 'rescheduled', 'active', 'completed'].includes(booking.status);
    const [mappedInfo, liveAvail, site] = await Promise.all([
      mappedWarehouse(booking.facility).catch(() => null),
      mappedAvailability(booking.facility, booking.start, booking.end).catch(() => null),
      get('settings', 'website'),
    ]);
    const gp = confirmed ? buildBookingGatePass(booking) : null;
    return {
      kind: 'confirmation',
      booking,
      confirmed,
      mappedDesign: mappedInfo?.design ?? null,
      occupancy: liveAvail?.snapshot.occupancy,
      gatePass: gp ? { ...gp.payload, token: gp.token } : null,
      waPhone: site?.whatsapp ? String(site.whatsapp) : booking.facilityContact,
      waEnabled: site?.whatsappEnabled !== false,
    };
  }

  if (view !== 'map') notFound();
  const [data, activeHold] = await Promise.all([
    publicSpaceLayout(id),
    current
      ? db.warehouseSpaceHold.findFirst({
          where: {
            warehouse: id,
            ownerId: current.id,
            state: { in: ['held', 'payment_started'] },
            expiresAt: { gt: new Date() },
          },
        })
      : null,
  ]);
  if (activeHold?.state === 'payment_started' && activeHold.bookingKey) {
    redirect('/warehouse-booking/checkout?hold=' + activeHold.id);
  }
  return {
    kind: 'map',
    id,
    warehouseTitle: data.warehouse.title,
    preview: Boolean(data.warehouse.preview),
    signedIn: !!current,
    query,
    layout: data.layout,
    version: data.version,
    assets: { background: data.background, images: data.images },
    initialHold: activeHold ? presentHold(activeHold) : null,
  };
}
