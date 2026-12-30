import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/layout/page-header';
import { NewInvoiceForm } from '@/components/invoices/new-invoice-form';

export const metadata = {
  title: 'New invoice | Personal Suite',
};

export default function NewInvoicePage() {
  return (
    <div className="space-y-6">
      <Link
        href="/finance"
        className="text-muted-foreground hover:text-foreground inline-flex min-h-11 items-center gap-1 text-sm md:min-h-0"
      >
        <ArrowLeft className="size-4" /> Finance
      </Link>
      <PageHeader title="New invoice" description="Pick the hours that go on this invoice" />
      <NewInvoiceForm />
    </div>
  );
}
