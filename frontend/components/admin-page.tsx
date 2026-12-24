import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { amountINR, currentRate, type Row } from '@shared/commerce-shared';
import type {
  AdminAnalyticsReport,
  AdminDashboardViewModel,
  PortalQuery,
} from '@shared/portal-view-contracts';
import { AccountSecurityCard } from './account-security';
import { AdminAuditLogsPanel } from './admin-audit-logs';
import { AdminAttendanceView } from './admin-attendance';
import { AdminEmployeesView } from './admin-employees';
import { AdminPlansAndRatesView, AdminSaasAnalyticsView } from './admin-saas';
import { AdminSystemOps } from './admin-system-ops';
import { AdminUsersView } from './admin-users';
import { AdminVerificationCenter } from './admin-verification';
import { AnimatedCard, AnimatedCardGrid } from './animated-card';
import { BookingCalendar, DockTimelineBoard } from './booking-calendar';
import { ControlCenter } from './control-center';
import { CustomerDetailView, CustomersAndLeadsDashboard } from './crm-admin';
import {
  AdminEditor,
  AdminTable,
  Archive,
  BookingOps,
  MilestoneForm,
  ProductCsv,
  RefundForm,
  TeamForm,
} from './dashboard-client';
import { MediaAdmin, RecordGallery } from './media-admin';
import { OperationsOverview, OperationsShell } from './operations';
import { DailyOpsInboxView } from './ops-inbox';
import { AccountRecord, BookingRecord, Denied } from './portal-shared-ui';
import { ReceivingDesk } from './receiving-desk';
import { GateVerificationPanel } from './warehouse-ops';

function Bars({
  title,
  items,
  currency = false,
}: {
  title: string;
  items: [string, number][];
  currency?: boolean;
}) {
  const maximum = Math.max(1, ...items.map((item) => item[1]));
  return (
    <article className="panel chart">
      <h3>{title}</h3>
      {items.length && items.some(([, value]) => value > 0) ? (
        items.map(([label, value]) => (
          <div className="bar-row" key={label}>
            <div>
              <span>{label}</span>
              <strong>{currency ? amountINR(value) : value.toLocaleString('en-IN')}</strong>
            </div>
            <progress value={value} max={maximum} aria-label={label} />
          </div>
        ))
      ) : (
        <p className="muted">No activity in this period.</p>
      )}
    </article>
  );
}

function AnalyticsView({ report, query }: { report: AdminAnalyticsReport; query: PortalQuery }) {
  const { counts } = report;
  const base: [string, string | number][] = [
    ['Visitors', counts.visitors],
    ['Sessions', counts.sessions],
    ['Returning visitors', counts.returning],
    ['Page views', counts.pageViews],
    ['Anonymous visitors', counts.anonymousVisitors],
    ['Registered visitors', counts.registeredVisitors],
    ['Leads', counts.leads],
    ['Quote requests', counts.quotes],
    ['Bookings', counts.bookings],
    ['Verified payments', counts.payments],
    ['Physical check-ins', counts.checkins],
    ['Orders', counts.orders],
    ['Repeat customers', counts.repeatCustomers],
    ['Upcoming arrivals', counts.arrivals],
    ['Product searches', counts.productSearches],
    ['Abandoned bookings', counts.abandonedBookings],
    ['Assistant conversations', counts.chats],
    ['Support tickets', counts.tickets],
    ['Gross received', amountINR(counts.revenue)],
    ['Refunded', amountINR(counts.refunds)],
    ['Average payment', amountINR(counts.averageOrder)],
  ];
  const conversion = counts.bookings ? Math.round((counts.confirmed / counts.bookings) * 100) + '%' : '—';
  return (
    <>
      <form className="filter-bar">
        <label>
          From
          <input type="date" name="start" defaultValue={query.start} />
        </label>
        <label>
          Through
          <input type="date" name="end" defaultValue={query.end} />
        </label>
        <button className="button secondary">Apply dates</button>
        <Link
          className="button secondary"
          href={
            '/api/admin/analytics?' +
            new URLSearchParams({ format: 'csv', start: query.start ?? '', end: query.end ?? '' })
          }
        >
          Export CSV
        </Link>
      </form>
      <AnimatedCardGrid variant="portal" disableParallax className="metric-cards">
        {[...base, ['Booking conversion', conversion] as const].map(([label, value]) => (
          <AnimatedCard key={label} variant="portal" interactive disableParallax className="panel">
            <span>{label}</span>
            <strong>{value}</strong>
          </AnimatedCard>
        ))}
      </AnimatedCardGrid>
      <p className="muted">
        Booking conversion uses confirmed paid bookings divided by booking records in the selected period.
        Website activity includes consenting browsers only.
      </p>
      <div className="chart-grid">
        <Bars
          title="Warehouse funnel"
          items={['Availability searches', 'Quotes', 'Checkout holds', 'Captured payments', 'Physical check-ins'].map(
            (label, index) => [label, report.funnel[index]],
          )}
        />
        <Bars title="Page views by day" items={report.visitorsByDay} />
        <Bars title="Leads by day" items={report.leadsByDay} />
        <Bars title="Bookings by day" items={report.bookingsByDay} />
        <Bars title="Gross payments by day" items={report.revenueByDay} currency />
        <Bars title="Customer activity by status" items={report.customerStatus} />
        <Bars title="Recorded work delivered" items={report.delivered} />
        <Bars title="Top pages" items={report.topPages} />
        <Bars title="Top services" items={report.topServices} />
        <Bars title="Top products" items={report.topProducts} />
        <Bars title="Traffic sources" items={report.acquisition} />
        <Bars title="Devices" items={report.devices} />
        <Bars
          title="Goods currently onsite"
          items={report.capacity.map((row) => [row.title + ' · capacity ' + row.capacity, row.onsite])}
        />
      </div>
      <section className="panel">
        <h3>Source records</h3>
        {report.records.length ? (
          <ul>
            {report.records.slice(0, 40).map((row) => (
              <li key={row.kind + row.key}>
                <Link
                  className="text-link"
                  href={
                    row.kind === 'milestone'
                      ? '/admin/customers?record=' + encodeURIComponent(row.ownerId ?? '')
                      : '/admin/' +
                        ({ booking: 'bookings', order: 'orders', payment: 'payments', lead: 'leads' }[row.kind] ??
                          'overview') +
                        '?record=' +
                        encodeURIComponent(row.key)
                  }
                >
                  {row.key} · {row.status}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p>No records in this period.</p>
        )}
      </section>
    </>
  );
}

function AdminRows({
  rows,
  area,
  kind,
  archivable,
  query,
}: {
  rows: Row[];
  area: string;
  kind?: string;
  archivable?: boolean;
  query: PortalQuery;
}) {
  return (
    <AdminTable
      rows={rows}
      area={area}
      kind={kind ?? area}
      archivable={!!archivable}
      initialQuery={query.q}
      initialStatus={query.status}
    />
  );
}

export function Dashboard({ data }: { data: AdminDashboardViewModel }) {
  if (data.denied) return <Denied admin />;
  const { branch } = data;
  let content: React.ReactNode;

  if (branch.kind === 'overview') {
    content = <OperationsOverview data={branch.data} exportLink={branch.exportLink} />;
  } else if (branch.kind === 'inbox') {
    content = <DailyOpsInboxView />;
  } else if (branch.kind === 'receiving') {
    content = <ReceivingDesk initialRef={branch.initialRef} />;
  } else if (branch.kind === 'plans') {
    content = <AdminPlansAndRatesView />;
  } else if (branch.kind === 'saas-analytics') {
    content = <AdminSaasAnalyticsView />;
  } else if (branch.kind === 'audit-logs') {
    content = <AdminAuditLogsPanel />;
  } else if (branch.kind === 'system') {
    content = (
      <div style={{ display: 'grid', gap: 20 }}>
        <AdminSystemOps />
        <AccountSecurityCard email={branch.email} />
      </div>
    );
  } else if (branch.kind === 'verifications') {
    content = <AdminVerificationCenter initial={branch.initial} canFinance={branch.canFinance} />;
  } else if (branch.kind === 'users') {
    content = <AdminUsersView initialUsers={branch.initialUsers} canEditRoles={branch.canEditRoles} />;
  } else if (branch.kind === 'employees') {
    content = <AdminEmployeesView initial={branch.initial} />;
  } else if (branch.kind === 'attendance') {
    content = <AdminAttendanceView initial={branch.initial} />;
  } else if (branch.kind === 'control-center') {
    content = <ControlCenter initial={branch.initial} initialTab={branch.initialTab} />;
  } else if (branch.kind === 'analytics') {
    content = <AnalyticsView report={branch.report} query={branch.query} />;
  } else if (branch.kind === 'media') {
    content = <MediaAdmin data={branch.mediaProps} />;
  } else if (branch.kind === 'team') {
    content = <TeamForm roles={branch.roles} />;
  } else if (branch.kind === 'customer_crm_detail') {
    content = <CustomerDetailView detail={branch.detail} staff={branch.staff} canDelete={branch.canDelete} />;
  } else if (branch.kind === 'customer_user_timeline') {
    content = (
      <>
        <Link className="text-link" href="/admin/customers?tab=users">
          All customers &amp; accounts
        </Link>
        <h2>{branch.selectedUser.name}</h2>
        <p>{branch.selectedUser.email}</p>
        <MilestoneForm customer={branch.selectedUser.id} services={branch.services} />
        <div className="record-list">
          {branch.timeline.map((row) => (
            <AccountRecord key={row.key} row={row} />
          ))}
        </div>
      </>
    );
  } else if (branch.kind === 'customer_dashboard') {
    content = (
      <CustomersAndLeadsDashboard
        data={branch.crmData}
        settings={branch.settings}
        users={branch.users}
        initialTab={branch.initialTab}
      />
    );
  } else {
    const {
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
    } = branch;
    content = (
      <>
        {query.saved && (
          <p className="form-success" role="status">
            Changes saved.
          </p>
        )}
        <div className="actions admin-actions">
          {create && (
            <Link className="button" href={'/admin/' + area + '?mode=new'}>
              Create {kind}
            </Link>
          )}
          {row && !singleton && (
            <Link className="button secondary" href={'/admin/' + area}>
              Back to list
            </Link>
          )}
          {preview && row?.published && (
            <Link className="button secondary" href={preview + row.key}>
              View public page
            </Link>
          )}
          {row && kind === 'product' && (
            <>
              <Link className="button secondary" href={'/admin/products?record=' + row.key + '&mode=preview'}>
                Preview
              </Link>
              <Link className="button secondary" href={'/admin/products?record=' + row.key + '&mode=copy'}>
                Duplicate
              </Link>
            </>
          )}
        </div>
        {kind === 'warehouse' && (
          <div className="actions">
            <Link className="button secondary" href="/admin/warehouse-layout-editor">
              Warehouse layout editor
            </Link>
            {row && (
              <>
                <Link className="button secondary" href={'/admin/warehouses/' + row.key}>
                  Warehouse operations <ArrowUpRight size={16} />
                </Link>
                <Link className="button secondary" href={'/admin/warehouses/' + row.key + '/pricing'}>
                  Pricing engine <ArrowUpRight size={16} />
                </Link>
              </>
            )}
          </div>
        )}
        {calendarData && (
          <>
            <BookingCalendar
              warehouses={calendarData.warehouses}
              bookings={calendarData.bookings}
              slots={calendarData.slots}
              blocks={calendarData.blocks}
            />
            <DockTimelineBoard warehouses={calendarData.warehouses} initialDocks={calendarData.initialDocks} />
            <GateVerificationPanel />
          </>
        )}
        {area === 'notifications' && !row && (
          <div className="actions">
            <Link className="button secondary" href="/admin/system">
              Open System Health &amp; Outbox <ArrowUpRight size={16} />
            </Link>
          </div>
        )}
        {area === 'products' && !editor && <ProductCsv products={rows} />}
        {kind === 'booking' && row && (
          <div className="two-col">
            <BookingRecord row={row} staff />
            {row.mapped ? (
              <Link
                className="button secondary"
                href={'/admin/warehouses/' + row.facility + '/bookings?record=' + row.key}
              >
                Manage mapped booking <ArrowUpRight size={16} />
              </Link>
            ) : (
              <BookingOps reference={row.key} slots={bookingOpsSlots} />
            )}
          </div>
        )}
        {kind === 'payment' && row && area !== 'refunds' && (
          <div className="two-col">
            <AccountRecord row={row} />
            <RefundForm payment={row} />
          </div>
        )}
        {row && ['order', 'lead', 'ticket', 'notification', 'conversation', 'document'].includes(row.kind) && (
          <AccountRecord row={row} />
        )}
        {row && ['media', 'audit', 'refund'].includes(row.kind) && (
          <section className="panel form">
            <h3>
              {row.kind === 'audit'
                ? 'Activity Change Record'
                : row.kind === 'refund'
                  ? 'Refund Record'
                  : 'Media Record'}{' '}
              · {row.key}
            </h3>
            <dl className="facts">
              {Object.entries(row)
                .filter(([, v]) => v != null && typeof v !== 'object')
                .map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{String(v)}</dd>
                  </div>
                ))}
            </dl>
            <details>
              <summary>Technical record details</summary>
              <pre className="raw-record">{JSON.stringify(row, null, 2)}</pre>
            </details>
          </section>
        )}
        {kind === 'role' && (
          <p className="muted">
            Enter one permission per line. Available scopes: warehouse, slot, booking, order, customer, analytics,
            lead, coupon, service, product, category, faq, testimonial, blog, legal, media, settings, seo, ticket,
            chatbot, payment, audit, notification.
          </p>
        )}
        {query.mode === 'preview' && row && kind === 'product' && (
          <article className="panel prose">
            {row.gallery?.[0] && <img src={row.gallery[0]} alt={row.title} />}
            {row.category && <small className="card-meta-inline">{row.category}</small>}
            <h2>{row.title}</h2>
            <p>{row.description}</p>
            <p>{row.priceType === 'quote' ? 'Request a quote' : amountINR(Number(currentRate(row)) * 100)}</p>
            <p>
              SKU {row.sku} · Stock {row.stock}
            </p>
            <Link className="button secondary" href={'/admin/products?record=' + row.key}>
              Edit product
            </Link>
          </article>
        )}
        {editor && query.mode !== 'preview' && (
          <AdminEditor
            key={query.mode ?? row?.key ?? area}
            kind={kind}
            row={
              query.mode === 'copy' && row
                ? { ...row, key: undefined, published: false, title: row.title + ' copy' }
                : (row ?? undefined)
            }
            area={area}
            facilities={facilities}
            mediaOptions={adminMediaOptions}
          />
        )}
        {recordGalleryProps && <RecordGallery data={recordGalleryProps} />}
        {row && create && query.mode !== 'copy' && <Archive kind={kind} reference={row.key} area={area} />}
        {!singleton && !row && query.mode !== 'new' && (
          <AdminRows rows={rows} area={area} kind={kind} archivable={create} query={query} />
        )}
      </>
    );
  }

  return (
    <OperationsShell
      entries={data.accessible}
      area={data.area}
      title={data.title}
      brand={data.brand}
      account={data.accountName}
      noticeCount={data.noticeCount}
    >
      {content}
    </OperationsShell>
  );
}
