import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { InvoiceDetail } from '@/components/invoices/invoice-detail';

export const metadata = {
  title: 'Invoice | Personal Suite',
};

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  return (
    <div className="space-y-6">
      <Link
        href="/finance"
        className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-1 text-sm md:min-h-0"
      >
        <ArrowLeft className="size-4" /> Finance
      </Link>
      <InvoiceDetail id={id} />
    </div>
  );
}
