import { LabelHub } from '@/components/workspace/hub-page';

export const metadata = {
  title: 'Label | Personal Suite',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LabelHub id={id} />;
}
