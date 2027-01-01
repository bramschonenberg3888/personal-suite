import { ClientHub } from '@/components/workspace/hub-page';

export const metadata = {
  title: 'Client | Personal Suite',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ClientHub id={id} />;
}
