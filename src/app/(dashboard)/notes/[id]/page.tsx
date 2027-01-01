import { NotePage } from '@/components/notes/note-page';

export const metadata = {
  title: 'Note | Personal Suite',
};

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NotePage id={id} />;
}
