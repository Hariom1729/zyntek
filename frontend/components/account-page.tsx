import Link from 'next/link';
import { amountINR, type Row } from '@shared/commerce-shared';
import type { AccountViewModel } from '@shared/portal-view-contracts';
import { visuals } from '@shared/visuals';
import { AccountInventoryPortal } from './account-inventory';
import { EmptyState, ScrollReveal } from './cinematic';
import { CustomerPortal } from './customer-portal';
import { GatePassCard } from './gate-pass';
import { PrintReceipt, Upload } from './interactive';
import { AccountRecord, BookingRecord, DateText } from './portal-shared-ui';

export function Account({ data }: { data: AccountViewModel }) {
  if (data.mode === 'inventory') {
    return (
      <CustomerPortal initial={data.portalData} section="bookings" brand={data.brand}>
        <AccountInventoryPortal initial={data.inventoryInitial} />
      </CustomerPortal>
    );
  }
  if (data.mode === 'booking_confirmation') {
    const { booking } = data;
    return (
      <CustomerPortal initial={data.portalData} section="bookings" brand={data.brand}>
        <ScrollReveal className="receipt-sheet panel">
          <small className="card-meta-inline">Warehouse confirmation</small>
          <h1>{booking.status === 'cancelled' ? 'Booking cancelled' : 'Your booking is confirmed'}</h1>
          <BookingRecord row={booking} confirmationPage />
          {booking.gatePass && (
            <div style={{ marginTop: 14 }}>
              <GatePassCard pass={booking.gatePass} compact />
            </div>
          )}
          <div className="actions">
            <a className="button" href={'/api/download/booking/' + booking.key}>
              Download confirmation
            </a>
            <PrintReceipt />
            <Link className="text-link" href="/account/bookings">
              All bookings
            </Link>
          </div>
        </ScrollReveal>
      </CustomerPortal>
    );
  }
  if (data.mode === 'payment_receipt') {
    const { payment } = data;
    const invoice = payment.invoice ?? {};
    return (
      <CustomerPortal initial={data.portalData} section="orders" brand={data.brand}>
        <article className="panel receipt-sheet">
          <small className="card-meta-inline">{invoice.merchant ?? 'ZYNTEK'}</small>
          <h1>Payment receipt</h1>
          <p>{invoice.merchantAddress}</p>
          {invoice.merchantGST && <p>Supplier GSTIN: {invoice.merchantGST}</p>}
          <p>
            {invoice.customer}
            {invoice.customerGST && ' · GSTIN ' + invoice.customerGST}
          </p>
          <dl className="facts">
            <div>
              <dt>Receipt</dt>
              <dd>{payment.receipt}</dd>
            </div>
            <div>
              <dt>Booking or order</dt>
              <dd>{payment.reference}</dd>
            </div>
            <div>
              <dt>Paid on</dt>
              <dd>
                <DateText value={payment.paidAt} />
              </dd>
            </div>
            {invoice.lines?.map((line: Row, index: number) => (
              <div key={index}>
                <dt>{line.label}</dt>
                <dd>{amountINR(line.amount)}</dd>
              </div>
            ))}
            <div>
              <dt>Discount</dt>
              <dd>{amountINR(invoice.discount)}</dd>
            </div>
            {invoice.shipping != null && (
              <div>
                <dt>Shipping</dt>
                <dd>{amountINR(invoice.shipping)}</dd>
              </div>
            )}
            <div>
              <dt>Tax</dt>
              <dd>{amountINR(invoice.tax)}</dd>
            </div>
            <div>
              <dt>Order total</dt>
              <dd>{amountINR(invoice.total)}</dd>
            </div>
            <div>
              <dt>Amount paid</dt>
              <dd>
                <strong>{amountINR(payment.amount)}</strong>
              </dd>
            </div>
            {payment.refunded > 0 && (
              <div>
                <dt>Refunded</dt>
                <dd>{amountINR(payment.refunded)}</dd>
              </div>
            )}
          </dl>
          <div className="actions">
            <a className="button" href={'/api/download/payment/' + payment.receipt}>
              Download receipt
            </a>
            <PrintReceipt />
            <Link className="text-link" href="/account/orders">
              All orders &amp; receipts
            </Link>
          </div>
        </article>
      </CustomerPortal>
    );
  }
  if (data.mode === 'portal_section') {
    return (
      <CustomerPortal
        initial={data.portalData}
        section={data.section}
        brand={data.brand}
        upgradeOpen={data.upgradeOpen}
      />
    );
  }
  return (
    <CustomerPortal initial={data.portalData} section="" brand={data.brand}>
      {data.section === 'documents' && (
        <div className="panel">
          <Upload privateFile label="Upload a supporting document" />
        </div>
      )}
      {!data.rows.length ? (
        <EmptyState
          title="There are no records here yet"
          description="Your records will appear here once created."
          image={visuals.hero}
          action={
            <Link className="text-link" href="/products">
              Explore products
            </Link>
          }
        />
      ) : (
        <div className="record-list">
          {data.rows.map((row) => (
            <AccountRecord key={row.kind + row.key} row={row} />
          ))}
        </div>
      )}
    </CustomerPortal>
  );
}
